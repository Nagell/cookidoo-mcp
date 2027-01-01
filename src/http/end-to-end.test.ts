// The whole way of a user through the app, with the real store on a real Postgres if there is
// one (TEST_DATABASE_URL) and a simulated Cookidoo.

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { SqlExecutor } from "../accounts/database.js";
import { neonExecutor } from "../accounts/neon.js";
import { postgresStore } from "../accounts/postgres-store.js";
import { unseal } from "../auth/tokens.js";
import { fakeAccount, fakeCookidoo } from "../../test/support/fake-cookidoo.js";
import { answerNeonFrom, createTestDatabase, testDatabaseUrl, type TestDatabase } from "../../test/support/local-postgres.js";
import { authorizePath, BASE, Browser, callTool, CALLBACK, clientId, mcp, testApp, token, verifier, type ClientTokens } from "../../test/support/test-app.js";

describe.skipIf(!testDatabaseUrl)("from the first sign-in to the end", () => {
  let database: TestDatabase;
  beforeAll(async () => {
    database = await createTestDatabase();
    answerNeonFrom(database.pool);
  });
  afterAll(() => database?.drop());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const json = async (res: Response) => (await res.json()) as Record<string, unknown>;

  it("links, uses, changes, renews and removes a connection, and leaks nothing on the way", async () => {
    const logs: string[] = [];
    for (const method of ["log", "info", "warn", "error"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void logs.push(args.map(String).join(" ")));
    }
    // Everything the database ever held, looked at after each step.
    const stored: string[] = [];
    const look = async () => {
      for (const table of ["users", "connections", "login_attempts", "used_tickets"]) stored.push(JSON.stringify((await database.pool.query(`SELECT * FROM ${table}`)).rows));
    };

    let expired = false;
    const urls: string[] = [];
    const fake = fakeCookidoo({
      strictRefresh: true,
      api: (req) => {
        urls.push(req.url);
        if (expired && req.headers.get("authorization") === "Bearer access-1") return new Response("expired", { status: 401 });
        return Response.json({ items: [{ recipeId: "r1", recipeContent: { name: "Suppe" } }] });
      },
    });
    const neon = neonExecutor(database.url);
    // Every second answer of the database gets lost, which must change nothing for the user.
    let answers = 0;
    const executor: SqlExecutor = {
      async execute(statements, signal) {
        const result = await neon.execute(statements, signal);
        if (answers++ % 2 === 0) throw new TypeError("fetch failed");
        return result;
      },
    };
    const { app, config } = testApp({ accounts: () => postgresStore(executor) });

    // Register, authorize, a wrong and a right password, back to the client.
    const id = await clientId(app);
    const browser = new Browser(app);
    const session = await browser.openLogin(authorizePath(id));
    expect((await browser.request(session)).status).toBe(200);
    expect((await browser.login(session, { password: "wrong-pass" })).status).toBe(401);
    const back = new URL(String((await json(await browser.login(session))).redirect));
    expect(Object.fromEntries(back.searchParams)).toMatchObject({ state: "client-state", iss: BASE });
    const code = back.searchParams.get("code") ?? "";
    await look();

    // Tokens, and tools with them.
    const exchanged = await token(app, { grant_type: "authorization_code", code, code_verifier: verifier, client_id: id, redirect_uri: CALLBACK });
    const t = (await exchanged.json()) as ClientTokens;
    expect((await token(app, { grant_type: "authorization_code", code, code_verifier: verifier, client_id: id, redirect_uri: CALLBACK })).status).toBe(400);
    expect((await callTool(app, t.access_token, "list_recipes")).body).toMatchObject({ count: 1, recipes: [{ name: "Suppe" }] });
    expired = true;
    expect((await callTool(app, t.access_token, "list_recipes")).isError).toBe(false);
    expect((await callTool(app, t.access_token, "list_recipes")).isError).toBe(false);
    expect(fake.calls).toMatchObject({ credentials: 2, refresh: 1 });
    await look();
    const renewed = (await (await token(app, { grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: id })).json()) as ClientTokens;

    // The settings from the chat.
    const { body: link } = await callTool(app, renewed.access_token, "account_settings");
    const [page, ticket = ""] = String(link.url).split("#t=");
    expect(page).toBe(`${BASE}/account/`);
    const visit = new Browser(app);
    const settings = await json(await visit.post("/account/session", { ticket }));
    const [connection] = settings.connections as Array<{ id: string }>;
    expect(settings).toMatchObject({ email: "stored@example.com", site: "de-DE", connections: [{ name: "Claude", status: "active", current: true }] });
    expect((await new Browser(app).post("/account/session", { ticket })).status).toBe(401);
    expect((await visit.post("/account/site", { site: "de-AT" })).status).toBe(200);
    await callTool(app, t.access_token, "list_recipes");
    expect(urls.at(-1)).toBe("https://cookidoo.at/created-recipes/de-AT");

    // Log in again for the same connection, log out, and come back with a login.
    expect((await visit.login(await visit.openLogin("/account/login?renew=1"))).status).toBe(200);
    await look();
    const visitCookie = visit.cookies.get("account_session")!.value;
    expect((await visit.post("/account/logout", {})).status).toBe(200);
    expect((await visit.request("/account/session")).status).toBe(401);
    expect((await mcp(app, t.access_token, "tools/list")).status).toBe(200);
    expect((await visit.login(await visit.openLogin("/account/login"))).status).toBe(200);
    expect(await json(await visit.request("/account/session"))).toMatchObject({ site: "de-AT", connections: [{ current: false }] });

    // Disconnect with a new link, so that the key at Cookidoo is revoked too.
    const again = String((await callTool(app, t.access_token, "account_settings")).body.url).split("#t=")[1];
    await visit.post("/account/session", { ticket: again });
    expect(await json(await visit.post("/account/disconnect", { connection: connection!.id }))).toEqual({ cookidoo_key: "revoked" });
    expect((await mcp(app, t.access_token, "tools/list")).status).toBe(401);
    for (const refresh_token of [t.refresh_token, renewed.refresh_token]) {
      expect(await json(await token(app, { grant_type: "refresh_token", refresh_token }))).toMatchObject({ error: "invalid_grant" });
    }
    expect(await json(await visit.post("/account/delete", { confirm: true }))).toEqual({ cookidoo_key: "revoked" });
    expect((await database.pool.query("SELECT 1 FROM users UNION ALL SELECT 1 FROM connections")).rows).toEqual([]);

    // Nothing secret in the database at any time, nor in the log.
    const { key } = await unseal(config.keys, "rt", t.refresh_token);
    const secrets = [fakeAccount.password, "wrong-pass", String(key), ...["access-1", "access-2", "refresh-0", "refresh-1", "login-2"], t.access_token, t.refresh_token, renewed.access_token, code, ticket, visitCookie];
    const everStored = stored.join("\n");
    const logged = logs.join("\n");
    expect(everStored).toContain("stored@example.com");
    expect(logs.length).toBeGreaterThan(20);
    for (const secret of secrets) {
      expect(everStored).not.toContain(secret);
      expect(logged).not.toContain(secret);
    }
    for (const personal of ["stored@example.com", fakeAccount.email, "account-1", connection!.id, id, "client-state", verifier]) expect(logged).not.toContain(personal);
    // The typed email is only there as a keyed hash.
    expect(everStored).not.toContain(fakeAccount.email);
    // No token of any of these logins is left alive, except the one that the renewal replaced.
    expect([...fake.active]).toEqual(["refresh-1"]);
  }, 30_000);
});
