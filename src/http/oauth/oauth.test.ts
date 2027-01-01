import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseUnavailableError } from "../../accounts/database.js";
import { deriveKeys, seal, sign, unseal } from "../../auth/tokens.js";
import { fakeCookidoo } from "../../../test/support/fake-cookidoo.js";
import { authorizePath, BASE, Browser, CALLBACK, clientId, codeFor, connect, mcp, register, testApp, token, verifier, type App } from "../../../test/support/test-app.js";

const CHATGPT = "https://chatgpt.com/connector_platform_oauth_redirect";

const setup = (env?: Record<string, string>) => {
  const made = testApp({ env });
  return { ...made, browser: new Browser(made.app) };
};
const req = (app: App, path: string, init?: RequestInit) => app.request(`${BASE}${path}`, init);
const authorize = (app: App, id: string, params: Record<string, string> = {}) => req(app, authorizePath(id, params));
const listTools = (app: App, accessToken?: string) => mcp(app, accessToken, "tools/list");
const exchange = (app: App, id: string, code: string, fields: Record<string, string> = {}) =>
  token(app, { grant_type: "authorization_code", code, code_verifier: verifier, client_id: id, redirect_uri: CALLBACK, ...fields });
const refresh = (app: App, refreshToken: string, fields: Record<string, string> = {}) => token(app, { grant_type: "refresh_token", refresh_token: refreshToken, ...fields });

beforeEach(() => {
  fakeCookidoo();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("discovery", () => {
  it("rejects /mcp without a token and points to the metadata", async () => {
    const { app } = setup();
    const res = await listTools(app);
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${BASE}/.well-known/oauth-protected-resource"`);
  });

  it("publishes the metadata AI clients need", async () => {
    const { app } = setup();
    const pr = (await (await req(app, "/.well-known/oauth-protected-resource")).json()) as Record<string, unknown>;
    expect(pr).toMatchObject({ resource: `${BASE}/mcp`, authorization_servers: [BASE] });
    const as = (await (await req(app, "/.well-known/oauth-authorization-server")).json()) as Record<string, unknown>;
    expect(as).toMatchObject({
      issuer: BASE,
      authorization_endpoint: `${BASE}/authorize`,
      token_endpoint: `${BASE}/token`,
      registration_endpoint: `${BASE}/register`,
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      authorization_response_iss_parameter_supported: true,
    });
  });
});

describe("registration", () => {
  it("accepts the callbacks of Claude and ChatGPT and loopback URIs", async () => {
    const { app } = setup();
    expect((await register(app, [CALLBACK, "https://claude.com/api/mcp/auth_callback"])).status).toBe(201);
    expect((await register(app, [CHATGPT], "ChatGPT")).status).toBe(201);
    expect((await register(app, ["http://localhost:6274/oauth/callback"])).status).toBe(201);
  });

  it("rejects every other redirect URI", async () => {
    const { app } = setup();
    const foreign = [
      "https://evil.example/callback",
      "https://chatgpt.com/connector/oauth/abc123",
      "https://chatgpt.com/connector_platform_oauth_redirect/x",
      `${CHATGPT}?next=https://evil.example`,
      "https://sub.chatgpt.com/connector_platform_oauth_redirect",
      "http://chatgpt.com/connector_platform_oauth_redirect",
      "http://localhost.evil.example/callback",
      "javascript:alert(1)",
    ];
    for (const uri of foreign) {
      for (const uris of [[uri], [CALLBACK, uri]]) {
        const res = await register(app, uris);
        expect(res.status, uri).toBe(400);
        expect(await res.json()).toMatchObject({ error: "invalid_redirect_uri" });
      }
    }
  });
});

describe("sign-in", () => {
  it("leads through the login page back to the client, with state and iss", async () => {
    const { app, browser } = setup();
    const id = await clientId(app);
    const res = await browser.login(await browser.openLogin(authorizePath(id)));
    const back = new URL(((await res.json()) as { redirect: string }).redirect);
    expect(`${back.origin}${back.pathname}`).toBe(CALLBACK);
    expect(back.searchParams.get("state")).toBe("client-state");
    expect(back.searchParams.get("iss")).toBe(BASE);

    const tokens = (await (await exchange(app, id, back.searchParams.get("code") ?? "")).json()) as { access_token: string; expires_in: number };
    expect(tokens.expires_in).toBe(3600);
    const tools = await listTools(app, tokens.access_token);
    expect(tools.status).toBe(200);
    expect(JSON.stringify(await tools.json())).toContain("list_recipes");
  });

  it("works for ChatGPT with its own callback", async () => {
    const { app, browser } = setup();
    const id = await clientId(app, [CHATGPT], "ChatGPT");
    const session = await browser.openLogin(authorizePath(id, { redirect_uri: CHATGPT }));
    expect(await (await browser.request(session)).json()).toMatchObject({ target: { kind: "web", host: "chatgpt.com" } });
    const back = new URL(((await (await browser.login(session)).json()) as { redirect: string }).redirect);
    expect(`${back.origin}${back.pathname}`).toBe(CHATGPT);
    expect(back.searchParams.get("iss")).toBe(BASE);
    expect((await exchange(app, id, back.searchParams.get("code") ?? "", { redirect_uri: CHATGPT })).status).toBe(200);
  });

  it("names the issuer, error and state in every refusal that goes back to the client", async () => {
    const { app } = setup();
    const id = await clientId(app);
    const cases: Array<[Record<string, string>, string]> = [
      [{ code_challenge_method: "plain" }, "invalid_request"],
      [{ code_challenge: "" }, "invalid_request"],
      [{ response_type: "token" }, "unsupported_response_type"],
      [{ resource: "https://other.example/mcp" }, "invalid_target"],
    ];
    for (const [params, error] of cases) {
      const back = new URL((await authorize(app, id, params)).headers.get("location") ?? "");
      expect(`${back.origin}${back.pathname}`).toBe(CALLBACK);
      expect(Object.fromEntries(back.searchParams)).toMatchObject({ error, iss: BASE, state: "client-state" });
    }
    // Too long for a cookie, which a browser would drop without a word.
    const back = new URL((await authorize(app, id, { state: "x".repeat(4_000) })).headers.get("location") ?? "");
    expect(Object.fromEntries(back.searchParams)).toMatchObject({ error: "invalid_request", iss: BASE });
  });

  it("never redirects to an address that is not registered", async () => {
    const { app } = setup();
    const id = await clientId(app);
    for (const redirect_uri of ["https://claude.com/api/mcp/auth_callback", "https://evil.example/", ""]) {
      const res = await authorize(app, id, { redirect_uri });
      expect([res.status, res.headers.get("location"), res.headers.get("set-cookie")]).toEqual([400, null, null]);
    }
    expect((await authorize(app, "forged")).status).toBe(400);
  });
});

describe("authorization code", () => {
  it("is refused with a wrong PKCE verifier, client or redirect URI", async () => {
    const { app, browser } = setup();
    const id = await clientId(app);
    const code = await codeFor(browser, id);
    for (const wrong of [{ code_verifier: "wrong" }, { client_id: await clientId(app, [CALLBACK], "Other") }, { redirect_uri: "https://claude.com/api/mcp/auth_callback" }]) {
      const res = await exchange(app, id, code, wrong as unknown as Record<string, string>);
      expect(res.status).toBe(400);
      expect(await res.json(), JSON.stringify(wrong)).toMatchObject({ error: "invalid_grant" });
    }
    expect((await exchange(app, id, code)).status).toBe(200);
  });

  it("works once, also when it arrives several times at once", async () => {
    const { app, browser } = setup();
    const id = await clientId(app);
    const code = await codeFor(browser, id);
    const results = await Promise.all([1, 2, 3].map(() => exchange(app, id, code)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 400, 400]);
    expect(await (await exchange(app, id, code)).json()).toMatchObject({ error: "invalid_grant" });
    // Another code of the same client is not affected.
    expect((await exchange(app, id, await codeFor(browser, id))).status).toBe(200);
  });

  it("stays good when the database goes away before it is marked as used", async () => {
    const { app, browser, db } = setup();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const id = await clientId(app);
    const code = await codeFor(browser, id);
    vi.spyOn(db.store, "useTicket").mockRejectedValueOnce(new DatabaseUnavailableError());
    const res = await exchange(app, id, code);
    expect([res.status, await res.json()]).toEqual([503, { error: "temporarily_unavailable" }]);
    expect((await exchange(app, id, code)).status).toBe(200);
  });

  it("is refused after 60 seconds", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { app, browser } = setup();
    const id = await clientId(app);
    const code = await codeFor(browser, id);
    vi.setSystemTime(Date.now() + 61_000);
    expect(await (await exchange(app, id, code)).json()).toMatchObject({ error: "invalid_grant" });
  });
});

describe("connector tokens", () => {
  it("refreshes with a valid refresh token and keeps the client bound to it", async () => {
    const { app, browser } = setup();
    const t = await connect(browser);
    const res = await refresh(app, t.refresh_token, { client_id: t.client_id });
    expect((await listTools(app, ((await res.json()) as { access_token: string }).access_token)).status).toBe(200);
    expect(await (await refresh(app, t.refresh_token, { client_id: "other" })).json()).toMatchObject({ error: "invalid_grant" });
  });

  it("ends a sign-in after 90 days, however often it is refreshed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { app, browser } = setup();
    let rt = (await connect(browser)).refresh_token;
    const day = 24 * 3600 * 1000;
    for (let i = 0; i < 3; i++) {
      vi.setSystemTime(Date.now() + 29 * day);
      const res = await refresh(app, rt);
      expect(res.status, `refresh ${i + 1}`).toBe(200);
      rt = ((await res.json()) as { refresh_token: string }).refresh_token;
    }
    vi.setSystemTime(Date.now() + 4 * day); // day 91
    const late = await refresh(app, rt);
    expect(late.status).toBe(400);
    expect(await late.text()).toMatch(/invalid_grant/);
  });

  it("are encrypted, so a client cannot read user, connection or key", async () => {
    const { browser, config, db } = setup();
    const t = await connect(browser);
    const { key } = await unseal(config.keys, "rt", t.refresh_token);
    const secrets = [String(key), "account-1", [...db.connections.keys()][0]!];
    for (const jwe of [t.access_token, t.refresh_token]) {
      expect(jwe.split(".")).toHaveLength(5);
      const readable = jwe.split(".").map((part) => Buffer.from(part, "base64url").toString("latin1")).join(" ");
      for (const secret of secrets) expect(readable).not.toContain(secret);
    }
  });

  it("stop at once when the connection is gone, also an unused code", async () => {
    const { app, browser, db } = setup();
    const t = await connect(browser);
    const code = await codeFor(browser, t.client_id);
    for (const id of [...db.connections.keys()]) await db.store.disconnect("account-1", id);
    const res = await listTools(app, t.access_token);
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain('error="invalid_token"');
    for (const answer of [await refresh(app, t.refresh_token), await exchange(app, t.client_id, code)]) {
      expect(answer.status).toBe(400);
      expect(await answer.json()).toMatchObject({ error: "invalid_grant" });
    }
  });

  it("only work for the user they name", async () => {
    const { app, browser, config, db } = setup();
    await connect(browser);
    const connection = [...db.connections.keys()][0]!;
    const stolen = await seal(config.keys, "at", { user: "account-2", connection, key: "k" }, { ttlSeconds: 60, audience: config.resource, issuer: config.baseUrl });
    expect((await listTools(app, stolen)).status).toBe(401);
  });

  it("from before the account linking are refused", async () => {
    const { app, browser, config } = setup();
    const { client_id } = await connect(browser);
    const aud = { ttlSeconds: 3600, audience: config.resource, issuer: config.baseUrl };
    const signed = await sign(config.keys, "at", { sub: "me@example.com", client_id }, aud);
    const sealed = await seal(config.keys, "at", { sub: "me@example.com", client_id }, aud);
    for (const old of [signed, sealed]) expect((await listTools(app, old)).status).toBe(401);
    const oldRefresh = await seal(config.keys, "rt", { sub: "me@example.com", client_id, session_end: Math.floor(Date.now() / 1000) + 3600 }, { ttlSeconds: 3600 });
    expect(await (await refresh(app, oldRefresh)).json()).toMatchObject({ error: "invalid_grant" });
  });

  it("need the audience and issuer of this server", async () => {
    const { app, browser, config } = setup();
    const claims = await unseal(config.keys, "at", (await connect(browser)).access_token);
    const { user, connection, key } = claims;
    for (const wrong of [{ audience: "https://other.example/mcp", issuer: config.baseUrl }, { audience: config.resource, issuer: "https://other.example" }, {}]) {
      expect((await listTools(app, await seal(config.keys, "at", { user, connection, key }, { ttlSeconds: 60, ...wrong }))).status).toBe(401);
    }
  });

  it("end when AUTH_SECRET rotates, with client ids and codes", async () => {
    const { app, browser } = setup();
    const t = await connect(browser);
    const code = await codeFor(browser, t.client_id);
    const { app: rotated } = setup({ AUTH_SECRET: randomBytes(32).toString("base64") });
    expect((await authorize(rotated, t.client_id)).status).toBe(400);
    expect(await (await exchange(rotated, t.client_id, code)).json()).toMatchObject({ error: "invalid_grant" });
    expect(await (await refresh(rotated, t.refresh_token)).json()).toMatchObject({ error: "invalid_grant" });
    expect((await listTools(rotated, t.access_token)).status).toBe(401);
  });

  it("cannot take the place of one another, nor can a ticket or cookie", async () => {
    const { app, browser, config, db } = setup();
    const t = await connect(browser);
    const access = await unseal(config.keys, "at", t.access_token);
    const { user, connection, key } = access;
    const everything = {
      ...{ user, connection, key, jti: "j", r: "r".repeat(22), purpose: "connect", client_id: t.client_id, client_name: "x" },
      ...{ redirect_uri: CALLBACK, code_challenge: new URLSearchParams(authorizePath("x").split("?")[1]).get("code_challenge"), access: { user, connection, key }, session_end: Date.now() },
    };
    // All claims are right for every use, so only the type tells them apart.
    const make = (typ: Parameters<typeof seal>[1]) => seal(config.keys, typ, everything, { ttlSeconds: 60, audience: config.resource, issuer: config.baseUrl });
    const uses: Record<string, (value: string) => Promise<boolean>> = {
      at: async (v) => (await listTools(app, v)).ok,
      rt: async (v) => (await refresh(app, v)).ok,
      code: async (v) => (await exchange(app, t.client_id, v)).ok,
      ticket: async (v) => (await new Browser(app).post("/account/session", { ticket: v })).ok,
      visit: async (v) => (await req(app, "/account/session", { headers: { Cookie: `account_session=${v}` } })).ok,
      login: async (v) => (await req(app, `/login/session?r=${"r".repeat(22)}`, { headers: { Cookie: `login_${"r".repeat(22)}=${v}` } })).ok,
    };
    for (const [use, works] of Object.entries(uses)) {
      for (const typ of ["at", "rt", "code", "ticket", "visit", "login", "cid"] as const) {
        expect(await works(await make(typ)), `${typ} used as ${use}`).toBe(typ === use);
      }
    }
    expect(db.connections.size).toBe(1);
  });
});

describe("database outage", () => {
  it("answers 503 instead of ending the sign-in, and the client goes on afterwards", async () => {
    const { app, browser, db } = setup();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const t = await connect(browser);
    const code = await codeFor(browser, t.client_id);
    db.setUnavailable(true);
    for (const res of [await listTools(app, t.access_token), await refresh(app, t.refresh_token), await exchange(app, t.client_id, code)]) {
      expect(res.status).toBe(503);
      expect(res.headers.get("www-authenticate")).toBeNull();
      expect(await res.json()).toEqual({ error: "temporarily_unavailable" });
    }
    // Without a token there is nothing to look up.
    expect((await listTools(app)).status).toBe(401);
    db.setUnavailable(false);
    expect((await listTools(app, t.access_token)).status).toBe(200);
    expect((await refresh(app, t.refresh_token)).status).toBe(200);
    expect((await exchange(app, t.client_id, code)).status).toBe(200);
  });
});

describe("AUTH_SECRET", () => {
  it("needs real base64 of at least 32 random bytes", () => {
    expect(() => deriveKeys(randomBytes(32).toString("base64"))).not.toThrow();
    expect(() => deriveKeys(randomBytes(48).toString("base64"))).not.toThrow();
    // A passphrase whose stray characters base64 would skip, too few bytes, one repeated byte.
    expect(() => deriveKeys("my cookidoo secret, it is very long and nobody will guess it!!")).toThrow(/openssl rand/);
    expect(() => deriveKeys(randomBytes(31).toString("base64"))).toThrow(/at least 32/);
    expect(() => deriveKeys("A".repeat(44))).toThrow(/random bytes/);
  });
});
