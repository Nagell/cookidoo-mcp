import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { seal } from "../../auth/tokens.js";
import { ENGLISH } from "../../i18n/index.js";
import { fakeAccount, fakeCookidoo, otherAccount, type FakeOptions } from "../../../test/support/fake-cookidoo.js";
import { BASE, Browser, callTool, connect, mcp, testApp, ticketFor } from "../../../test/support/test-app.js";

const LOGIN_REQUIRED = { status: 401, body: { error: "login_required" } };
const INVALID_INPUT = { status: 400, body: { error: "invalid_input" } };

const answer = async (res: Response) => ({ status: res.status, body: (await res.json()) as Record<string, unknown> });

// One user with two AI apps, and a browser that opened the link from the first one.
async function setup(cookidoo: FakeOptions = {}) {
  const fake = fakeCookidoo({ strictRefresh: true, ...cookidoo });
  const made = testApp();
  const first = await connect(new Browser(made.app), {}, "Claude");
  const second = await connect(new Browser(made.app), {}, "ChatGPT");
  const [firstId, secondId] = [...made.db.connections.keys()] as [string, string];
  const ticket = await ticketFor(made.app, first.access_token);
  const browser = new Browser(made.app);
  const open = await browser.post("/account/session", { ticket });
  return { ...made, fake, first, second, firstId, secondId, ticket, browser, open };
}

async function loggedIn(app: Awaited<ReturnType<typeof setup>>["app"], form = {}) {
  const browser = new Browser(app);
  expect((await browser.login(await browser.openLogin("/account/login"), form)).status).toBe(200);
  return browser;
}

const settings = async (browser: Browser) => answer(await browser.request("/account/session"));
const names = async (browser: Browser) => ((await settings(browser)).body.connections as Array<{ name: string }>).map((c) => c.name);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("opening the settings", () => {
  it("works with a ticket from the chat, and again with the cookie", async () => {
    const { browser, open, firstId, secondId } = await setup();
    const { status, body } = await answer(open);
    expect(status).toBe(200);
    expect(body).toEqual({
      email: "stored@example.com",
      site: "de-DE",
      sites: expect.arrayContaining([{ id: "de-AT", name: { de: "Österreich", en: "Austria" } }]),
      connections: [
        { id: firstId, name: "Claude", created_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/), last_used_at: expect.any(String), status: "active", current: true },
        { id: secondId, name: "ChatGPT", created_at: expect.any(String), last_used_at: null, status: "active", current: false },
      ],
      operator: { name: "Example Name", contact: "contact@example.com" },
      repo_url: "https://github.com/example/cookidoo-mcp",
    });
    expect(open.headers.get("cache-control")).toBe("no-store");
    expect(await settings(browser)).toEqual({ status: 200, body });
    const cookie = browser.cookies.get("account_session")!;
    for (const part of ["Max-Age=900", "Path=/account", "HttpOnly", "Secure", "SameSite=Strict"]) expect(cookie.attributes).toContain(part);
  });

  it("shows a connection whose Cookidoo login has ended as expired", async () => {
    const { browser, db, firstId } = await setup();
    db.connections.get(firstId)!.refreshExpiresAt = new Date(0);
    expect((await settings(browser)).body.connections).toMatchObject([{ status: "expired" }, { status: "active" }]);
  });

  it("asks for a login without a cookie, with a used or wrong ticket, and with a wrong cookie", async () => {
    const { app, config, ticket, firstId } = await setup();
    const browser = new Browser(app);
    expect(await settings(browser)).toEqual(LOGIN_REQUIRED);
    const forged = await seal(config.keys, "rt", { jti: "j", user: "account-1", connection: firstId, key: "k" }, { ttlSeconds: 60 });
    for (const bad of [ticket, `${ticket}x`, "", "x", forged]) expect(await answer(await browser.post("/account/session", { ticket: bad }))).toEqual(LOGIN_REQUIRED);
    expect(await answer(await browser.post("/account/session", {}))).toEqual(INVALID_INPUT);
    browser.cookies.set("account_session", { value: ticket, path: "/account", attributes: "" });
    expect(await settings(browser)).toEqual(LOGIN_REQUIRED);
  });

  it("keeps an open visit when the same link is opened a second time", async () => {
    const { browser, ticket } = await setup();
    expect(await answer(await browser.post("/account/session", { ticket }))).toEqual(LOGIN_REQUIRED);
    expect((await settings(browser)).status).toBe(200);
  });

  it("asks for a login when the ticket is older than 15 minutes, or the visit", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { app, first, browser } = await setup();
    const late = await ticketFor(app, first.access_token);
    vi.setSystemTime(Date.now() + 899_000);
    expect((await settings(browser)).status).toBe(200);
    vi.setSystemTime(Date.now() + 2_000);
    expect(await settings(browser)).toEqual(LOGIN_REQUIRED);
    expect(await answer(await browser.post("/account/session", { ticket: late }))).toEqual(LOGIN_REQUIRED);
    expect(await answer(await browser.post("/account/site", { site: "de-AT" }))).toEqual(LOGIN_REQUIRED);
  });

  it("lets a ticket in once, also when two browsers open it at the same time", async () => {
    const { app, first } = await setup();
    const ticket = await ticketFor(app, first.access_token);
    const results = await Promise.all([1, 2, 3].map(() => new Browser(app).post("/account/session", { ticket })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 401, 401]);
  });

  it("refuses a ticket whose connection was removed", async () => {
    const { app, db, first, firstId } = await setup();
    const ticket = await ticketFor(app, first.access_token);
    await db.store.disconnect("account-1", firstId);
    expect(await answer(await new Browser(app).post("/account/session", { ticket }))).toEqual(LOGIN_REQUIRED);
  });

  it("keeps the ticket good when the database does not answer", async () => {
    const { app, db, first } = await setup();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ticket = await ticketFor(app, first.access_token);
    const browser = new Browser(app);
    db.setUnavailable(true);
    const unavailable = { status: 503, body: { error: "unavailable" } };
    expect(await answer(await browser.post("/account/session", { ticket }))).toEqual(unavailable);
    db.setUnavailable(false);
    expect((await browser.post("/account/session", { ticket })).status).toBe(200);
    db.setUnavailable(true);
    expect(await settings(browser)).toEqual(unavailable);
    for (const [path, body] of [["site", { site: "de-AT" }], ["disconnect", { connection: "c1" }], ["delete", { confirm: true }]] as const) {
      expect(await answer(await browser.post(`/account/${path}`, body)), path).toEqual(unavailable);
    }
  });

  it("leads from /account to the page", async () => {
    const res = await testApp().app.request(`${BASE}/account`);
    expect([res.status, res.headers.get("location")]).toEqual([302, "/account/"]);
  });
});

describe("requests from another site", () => {
  it("change nothing, whatever the address", async () => {
    const { app, browser, db, firstId, first } = await setup();
    const ticket = await ticketFor(app, first.access_token);
    const requests: Record<string, unknown> = {
      session: { ticket },
      site: { site: "de-AT" },
      disconnect: { connection: firstId },
      delete: { confirm: true },
      logout: {},
    };
    for (const [path, body] of Object.entries(requests)) {
      for (const Origin of ["https://evil.example", "null", ""]) expect((await browser.post(`/account/${path}`, body, { Origin })).status, path).toBe(403);
      expect((await browser.post(`/account/${path}`, body, { "Content-Type": "text/plain" })).status, path).toBe(415);
      expect((await browser.request(`/account/${path}`, { method: "POST", body: JSON.stringify(body) })).status, path).toBe(403);
    }
    expect(db.users.get("account-1")?.site).toBe("de-DE");
    expect(db.connections.size).toBe(2);
    expect((await settings(browser)).status).toBe(200);
    expect((await new Browser(app).post("/account/session", { ticket })).status).toBe(200);
  });
});

describe("site", () => {
  it("changes for the next call of every connection: address, locale and label language", async () => {
    const urls: string[] = [];
    const { app, browser, first, second } = await setup({
      api: (req) => {
        urls.push(req.url);
        return Response.json({ items: [] });
      },
    });
    expect(await answer(await browser.post("/account/site", { site: "en-GB" }))).toEqual({ status: 200, body: { site: "en-GB" } });
    expect((await settings(browser)).body.site).toBe("en-GB");
    for (const t of [first, second]) {
      await callTool(app, t.access_token, "list_recipes");
      expect(urls.pop()).toBe("https://cookidoo.co.uk/created-recipes/en-GB");
      expect(await (await mcp(app, t.access_token, "tools/list")).text()).toContain(JSON.stringify(ENGLISH.examples.labels).slice(1, -1));
    }
  });

  it("must be one of the list", async () => {
    const { browser, db } = await setup();
    for (const body of [{}, { site: "fr-FR" }, { site: "de-de" }, { site: { id: "de-AT" } }]) expect(await answer(await browser.post("/account/site", body))).toEqual(INVALID_INPUT);
    expect(db.users.get("account-1")?.site).toBe("de-DE");
  });
});

describe("disconnect", () => {
  it("revokes the key of the app that opened the page, and the visit goes on without it", async () => {
    const { app, browser, fake, first, firstId } = await setup();
    expect([...fake.active]).toEqual(["refresh-0", "login-2"]);
    expect(await answer(await browser.post("/account/disconnect", { connection: firstId }))).toEqual({ status: 200, body: { cookidoo_key: "revoked" } });
    expect([...fake.active]).toEqual(["login-2"]);
    expect((await mcp(app, first.access_token, "tools/list")).status).toBe(401);
    expect((await settings(browser)).body.connections).toMatchObject([{ name: "ChatGPT", current: false }]);
    expect(await answer(await browser.post("/account/disconnect", { connection: firstId }))).toEqual({ status: 404, body: { error: "not_found" } });
  });

  it("does not make the visit longer", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { browser, firstId } = await setup();
    vi.setSystemTime(Date.now() + 600_000);
    await browser.post("/account/disconnect", { connection: firstId });
    expect((await settings(browser)).status).toBe(200);
    vi.setSystemTime(Date.now() + 301_000);
    expect(await settings(browser)).toEqual(LOGIN_REQUIRED);
  });

  it("deletes another app and lets its key expire", async () => {
    const { browser, fake, secondId } = await setup();
    expect(await answer(await browser.post("/account/disconnect", { connection: secondId }))).toEqual({ status: 200, body: { cookidoo_key: "expires" } });
    expect(fake.calls.revoke).toBe(0);
    expect(await names(browser)).toEqual(["Claude"]);
  });

  it("without a ticket only deletes", async () => {
    const { app, db, firstId } = await setup();
    const browser = await loggedIn(app);
    expect(await answer(await browser.post("/account/disconnect", { connection: firstId }))).toEqual({ status: 200, body: { cookidoo_key: "expires" } });
    expect(db.connections.has(firstId)).toBe(false);
  });

  it("deletes the connection even if the revocation fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { browser, db, firstId } = await setup({ revoke: () => new Response("down", { status: 503 }) });
    expect(await answer(await browser.post("/account/disconnect", { connection: firstId }))).toEqual({ status: 200, body: { cookidoo_key: "expires" } });
    expect(db.connections.has(firstId)).toBe(false);
  });

  it("does not claim a revocation while another instance is refreshing the key", async () => {
    const { browser, db, fake, firstId } = await setup();
    await db.store.takeLease("account-1", firstId, "other-instance");
    expect(await answer(await browser.post("/account/disconnect", { connection: firstId }))).toEqual({ status: 200, body: { cookidoo_key: "expires" } });
    expect(fake.calls.revoke).toBe(0);
  });

  it("answers not_found for somebody else's connection and changes nothing", async () => {
    const { app, browser, db, fake } = await setup();
    await connect(new Browser(app), otherAccount, "Theirs");
    const theirs = [...db.connections.values()].find((c) => c.userId === "account-2")!.id;
    for (const connection of [theirs, randomUUID(), "x\u0000", "' OR 1=1"]) {
      expect(await answer(await browser.post("/account/disconnect", { connection }))).toEqual({ status: 404, body: { error: "not_found" } });
    }
    for (const body of [{}, { connection: "" }, { connection: 1 }]) expect(await answer(await browser.post("/account/disconnect", body))).toEqual(INVALID_INPUT);
    expect(db.connections.size).toBe(3);
    expect(fake.calls.revoke).toBe(0);
  });
});

describe("delete everything", () => {
  it("removes the user and all connections and ends the visit and every AI client", async () => {
    const { app, browser, db, fake, first, second } = await setup();
    await connect(new Browser(app), otherAccount);
    expect(await answer(await browser.post("/account/delete", { confirm: true }))).toEqual({ status: 200, body: { cookidoo_key: "expires" } });
    expect([...db.users.keys()]).toEqual(["account-2"]);
    expect([...db.connections.values()].map((c) => c.userId)).toEqual(["account-2"]);
    expect(fake.active.has("refresh-0")).toBe(false);
    expect(browser.cookies.size).toBe(0);
    for (const t of [first, second]) expect((await mcp(app, t.access_token, "tools/list")).status).toBe(401);
  });

  it("says revoked only when no key was left alive at Cookidoo", async () => {
    const { browser, db, secondId } = await setup();
    // Its login has ended, so there is nothing to cancel any more.
    db.connections.get(secondId)!.refreshExpiresAt = new Date(0);
    expect(await answer(await browser.post("/account/delete", { confirm: true }))).toEqual({ status: 200, body: { cookidoo_key: "revoked" } });
  });

  it("does nothing without the confirmation, and a copy of the cookie is worthless afterwards", async () => {
    const { app, browser, db } = await setup();
    for (const body of [{}, { confirm: false }, { confirm: "true" }, null]) expect(await answer(await browser.post("/account/delete", body))).toEqual(INVALID_INPUT);
    expect(db.users.size).toBe(1);
    const copy = new Browser(app);
    for (const [name, cookie] of browser.cookies) copy.cookies.set(name, cookie);
    await browser.post("/account/delete", { confirm: true });
    expect(await settings(copy)).toEqual(LOGIN_REQUIRED);
    expect(await answer(await copy.post("/account/delete", { confirm: true }))).toEqual(LOGIN_REQUIRED);
  });
});

describe("logging out", () => {
  it("ends only this visit", async () => {
    const { app, browser, db, first, firstId } = await setup();
    expect(await answer(await browser.post("/account/logout", {}))).toEqual({ status: 200, body: {} });
    expect(browser.cookies.size).toBe(0);
    for (const res of [
      await browser.request("/account/session"),
      await browser.post("/account/site", { site: "de-AT" }),
      await browser.post("/account/disconnect", { connection: firstId }),
      await browser.post("/account/delete", { confirm: true }),
      await browser.post("/account/logout", {}),
    ]) {
      expect(await answer(res)).toEqual(LOGIN_REQUIRED);
    }
    expect(db.users.get("account-1")?.site).toBe("de-DE");
    expect(db.connections.size).toBe(2);
    expect((await callTool(app, first.access_token, "list_recipes")).isError).toBe(false);
  });
});

describe("tools and the account", () => {
  it("each user reaches only their own Cookidoo account and site", async () => {
    const seen: string[] = [];
    const { app, fake, first } = await setup({
      api: (req) => {
        seen.push(`${fake.owners.get((req.headers.get("authorization") ?? "").slice(7))} ${new URL(req.url).host}`);
        return Response.json({ items: [] });
      },
    });
    const other = await connect(new Browser(app), { ...otherAccount, site: "de-CH" });
    await Promise.all([callTool(app, first.access_token, "list_recipes"), callTool(app, other.access_token, "list_recipes")]);
    expect(seen.sort()).toEqual(["account-1 cookidoo.de", "account-2 cookidoo.ch"]);
  });

  it("an ended login gives a tool error with a link that leads to the renewal", async () => {
    const { app, db, first, firstId } = await setup({ refreshOk: false, api: () => new Response("expired", { status: 401 }) });
    const { isError, body } = await callTool(app, first.access_token, "list_recipes");
    expect(isError).toBe(true);
    const ticket = /\/account\/#t=([\w.-]+) /.exec(String(body.error))?.[1];
    const browser = new Browser(app);
    const opened = await answer(await browser.post("/account/session", { ticket }));
    expect(opened.body.connections).toMatchObject([{ id: firstId, status: "expired", current: true }, {}]);
    expect((await browser.login(await browser.openLogin("/account/login?renew=1"), fakeAccount)).status).toBe(200);
    expect(db.connections.get(firstId)!.refreshExpiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("say that the service is unavailable when the database goes away during a call", async () => {
    const { app, db, first } = await setup({
      api: () => {
        db.setUnavailable(true);
        return new Response("expired", { status: 401 });
      },
    });
    const { isError, body } = await callTool(app, first.access_token, "list_recipes");
    expect(isError).toBe(true);
    expect(body.error).toMatch(/temporarily unavailable/);
  });
});
