import { afterEach, describe, expect, it, vi } from "vitest";
import { DatabaseUnavailableError } from "../../accounts/database.js";
import type { AccountStore } from "../../accounts/store.js";
import { decryptTokens } from "../../accounts/token-encryption.js";
import { seal, unseal } from "../../auth/tokens.js";
import { fakeAccountStore } from "../../../test/support/fake-account-store.js";
import { fakeAccount, fakeCookidoo, otherAccount, type FakeOptions } from "../../../test/support/fake-cookidoo.js";
import { authorizePath, BASE, Browser, callTool, CALLBACK, clientId, connect, testApp, ticketFor, token, verifier, type App } from "../../../test/support/test-app.js";

const SITES = [
  { id: "de-DE", name: { de: "Deutschland", en: "Germany" } },
  { id: "de-AT", name: { de: "Österreich", en: "Austria" } },
  { id: "de-CH", name: { de: "Schweiz", en: "Switzerland" } },
  { id: "en-GB", name: { de: "Vereinigtes Königreich", en: "United Kingdom" } },
];
const DETAILS = { sites: SITES, operator: { name: "Example Name", contact: "contact@example.com" }, repo_url: "https://github.com/example/cookidoo-mcp" };

function setup(cookidoo: FakeOptions = {}, accounts?: (store: AccountStore) => AccountStore) {
  const fake = fakeCookidoo({ strictRefresh: true, ...cookidoo });
  const db = fakeAccountStore();
  const { app, config } = testApp({ accounts: () => accounts?.(db.store) ?? db.store });
  return { fake, db, app, config, browser: new Browser(app) };
}

const start = async (browser: Browser, params: Record<string, string> = {}) => browser.openLogin(authorizePath(await clientId(browser.app), params));
const answer = async (res: Response) => ({ status: res.status, body: (await res.json()) as Record<string, unknown> });

// A browser that came to the settings page with a link from the chat.
async function visitor(app: App, accessToken: string): Promise<Browser> {
  const browser = new Browser(app);
  expect((await browser.post("/account/session", { ticket: await ticketFor(app, accessToken) })).status).toBe(200);
  return browser;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GET /login/session", () => {
  it("says what to show, without the database or Cookidoo", async () => {
    const { browser, db, fake } = setup();
    const session = await start(browser);
    db.setUnavailable(true);
    const res = await browser.request(session);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await answer(res)).toEqual({ status: 200, body: { purpose: "connect", target: { kind: "web", host: "claude.ai" }, email: null, site: null, ...DETAILS } });
    expect(fake.fetchMock).not.toHaveBeenCalled();
  });

  it("names an app on this computer without a host", async () => {
    const { app, browser } = setup();
    const uri = "http://localhost:6274/callback";
    const session = await browser.openLogin(authorizePath(await clientId(app, [uri]), { redirect_uri: uri }));
    expect((await answer(await browser.request(session))).body.target).toEqual({ kind: "local", host: null });
  });

  it("fills in email and country for a login again, and shows the settings as target", async () => {
    const { app, browser } = setup();
    const t = await connect(browser, { site: "de-AT" });
    const visit = await visitor(app, t.access_token);
    const session = await visit.openLogin("/account/login?renew=1");
    expect((await answer(await visit.request(session))).body).toMatchObject({ purpose: "renew", target: { kind: "account", host: null }, email: "stored@example.com", site: "de-AT" });
    const plain = await visit.openLogin("/account/login");
    expect((await answer(await visit.request(plain))).body).toMatchObject({ purpose: "account", target: { kind: "account", host: null }, email: null, site: null });
  });
});

describe("the login cookie", () => {
  it("is out of reach for scripts and other sites and ends after 10 minutes", async () => {
    const { browser } = setup();
    await start(browser);
    const [name, cookie] = [...browser.cookies][0]!;
    expect(name).toMatch(/^login_[\w-]{22}$/);
    for (const part of ["Max-Age=600", "Path=/login", "HttpOnly", "Secure", "SameSite=Strict"]) expect(cookie.attributes).toContain(part);
  });

  it("works on http://localhost during development, without Secure", async () => {
    fakeCookidoo();
    const base = "http://localhost:3000";
    const { app } = testApp({ env: { PUBLIC_BASE_URL: base } });
    const browser = new Browser(app, base);
    const session = await browser.openLogin(authorizePath(await clientId(app, undefined, undefined, base)));
    expect([...browser.cookies.values()][0]!.attributes).not.toContain("Secure");
    const res = await browser.login(session);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { redirect: string }).redirect).toContain(`iss=${encodeURIComponent(base)}`);
  });
});

describe("request_expired", () => {
  const EXPIRED = { status: 410, body: { error: "request_expired" } };

  async function refused(browser: Browser, session: string) {
    expect(await answer(await browser.request(session))).toEqual(EXPIRED);
    expect(await answer(await browser.login(session))).toEqual(EXPIRED);
  }

  it("is the answer without a cookie, and nothing goes to Cookidoo", async () => {
    const { app, browser, fake } = setup();
    await refused(new Browser(app), await start(browser));
    for (const session of ["/login/session", "/login/session?r=", "/login/session?r=a%3Db%3B"]) await refused(browser, session);
    expect(fake.fetchMock).not.toHaveBeenCalled();
  });

  it("is the answer to a forged or foreign cookie", async () => {
    const { browser, config, fake } = setup();
    const session = await start(browser);
    const other = await start(browser);
    const [first, second] = [...browser.cookies.keys()] as [string, string];
    const own = browser.cookies.get(first)!;
    const r = first.slice("login_".length);
    const values = [
      // The cookie of another login, another kind of token, a token of another purpose mix.
      browser.cookies.get(second)!.value,
      await seal(config.keys, "visit", { r, purpose: "account" }, { ttlSeconds: 60 }),
      await seal(config.keys, "login", { r, purpose: "connect" }, { ttlSeconds: 60 }),
      `${own.value.slice(0, -4)}AAAA`,
      "x",
    ];
    for (const value of values) {
      browser.cookies.set(first, { ...own, value });
      await refused(browser, session);
    }
    expect((await browser.request(other)).status).toBe(200);
    expect(fake.fetchMock).not.toHaveBeenCalled();
  });

  it("is the answer after 10 minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { browser, fake } = setup();
    const session = await start(browser);
    vi.setSystemTime(Date.now() + 601_000);
    await refused(browser, session);
    expect(fake.fetchMock).not.toHaveBeenCalled();
  });

  it("is the answer when the login was used, even with a copy of the cookie", async () => {
    const { app, browser, db, fake } = setup();
    const session = await start(browser);
    const copy = new Browser(app);
    for (const [name, cookie] of browser.cookies) copy.cookies.set(name, cookie);
    expect((await browser.login(session)).status).toBe(200);
    expect(browser.cookies.size).toBe(0);
    await refused(browser, session);
    expect(await answer(await copy.login(session))).toEqual(EXPIRED);
    expect(fake.calls.credentials).toBe(1);
    expect(db.connections.size).toBe(1);
  });

  it("lets only one of two submissions at the same time win, and revokes the other's tokens", async () => {
    const { browser, db, fake } = setup();
    const session = await start(browser);
    // Both are past the first check before either is finished.
    const original = globalThis.fetch;
    const waiting: Array<() => void> = [];
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      if (input.endsWith("/login-srv/login")) {
        await new Promise<void>((go) => {
          waiting.push(go);
          if (waiting.length === 2) for (const next of waiting) next();
        });
      }
      return original(input, init);
    });
    const results = await Promise.all([browser.login(session), browser.login(session)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 410]);
    expect(db.connections.size).toBe(1);
    expect(fake.active.size).toBe(1);
    expect(fake.calls.revoke).toBe(1);
  });
});

describe("POST /login/session", () => {
  it("refuses another site and anything but JSON before it reads the cookie", async () => {
    const { browser, db, fake } = setup();
    const session = await start(browser);
    const body = JSON.stringify({ ...fakeAccount, site: "de-DE" });
    const json = "application/json";
    const attempts: Array<[Record<string, string>, number]> = [
      [{ "Content-Type": json }, 403],
      ...["https://evil.example", "null", `${BASE}.evil.example`, `${BASE}/`, `${BASE}:443`, "http://mcp.example.test"].map((Origin): [Record<string, string>, number] => [{ Origin, "Content-Type": json }, 403]),
      ...["text/plain", "application/x-www-form-urlencoded", "text/plain; application/json", "application/jsonp"].map((type): [Record<string, string>, number] => [{ Origin: BASE, "Content-Type": type }, 415]),
    ];
    for (const [headers, status] of attempts) {
      expect((await browser.request(session, { method: "POST", headers, body })).status, JSON.stringify(headers)).toBe(status);
    }
    expect((await browser.login(session, { password: "x".repeat(20_000) })).status).toBe(413);
    expect(fake.fetchMock).not.toHaveBeenCalled();
    expect(db.users.size).toBe(0);
    // The login itself is still good.
    expect((await browser.request(session, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/json; charset=utf-8" }, body })).status).toBe(200);
  });

  it("answers invalid_input for a missing field or an unknown country", async () => {
    const { browser, fake } = setup();
    const session = await start(browser);
    for (const form of [{ email: undefined }, { email: "  " }, { email: "a\u0000b@example.com" }, { password: "" }, { password: 1 }, { site: "fr-FR" }, { site: undefined }, { site: ["de-DE"] }]) {
      expect(await answer(await browser.login(session, form)), JSON.stringify(form)).toEqual({ status: 400, body: { error: "invalid_input" } });
    }
    expect((await browser.request(session, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/json" }, body: "{" })).status).toBe(400);
    expect(fake.fetchMock).not.toHaveBeenCalled();
  });

  it("answers invalid_input for what cannot be an email, and counts no attempt", async () => {
    const { browser, db, fake } = setup();
    const session = await start(browser);
    const attempts = vi.spyOn(db.store, "recordAttempt");
    for (const email of ["me", "me@", "@example.com", "me example.com", "m e@example.com", "me@exam ple.com", "me@example.com@example.org", "me@example.com, other@example.com", "me\u3000@example.com"]) {
      expect(await answer(await browser.login(session, { email })), email).toEqual({ status: 400, body: { error: "invalid_input" } });
    }
    expect(attempts).not.toHaveBeenCalled();
    expect(fake.fetchMock).not.toHaveBeenCalled();
  });

  it("takes every valid kind of address to Cookidoo, as typed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const valid = ["Me+Recipes@example.com", "o'brien@example.co.uk", "!#$%&'*/=?^_`{|}~-@example.com", "m\u00fcller@k\u00f6che.example", "\u7528\u6237@\u4f8b\u5b50.example", "me@xn--kche-5qa.example", "me@mail.sub.example.museum", "me@[192.0.2.1]", '"a b"@example.com', '"a@b"@example.com', "a@b.example", "me@example"];
    for (const [i, email] of valid.entries()) {
      const { app, fake } = setup();
      const browser = new Browser(app, BASE, `198.51.100.${i}`);
      expect((await browser.login(await start(browser), { email })).status, email).toBe(401);
      const sent = fake.fetchMock.mock.calls.find(([url]) => String(url).endsWith("/login-srv/login"))![1]!.body as string;
      expect(new URLSearchParams(sent).get("username")).toBe(email);
    }
  });

  it("stores a new user and the connection, with the country, the client's name and the exact end", async () => {
    const end = Math.floor(Date.now() / 1000) + 29 * 86_400;
    const { app, browser, config, db } = setup({ introspect: () => Response.json({ active: true, exp: end }) });
    const t = await connect(browser, { site: "en-GB" }, "Claude\u0000 Code\n");
    expect([...db.users.values()]).toMatchObject([{ id: "account-1", email: "stored@example.com", site: "en-GB" }]);
    const [row] = [...db.connections.values()];
    expect(row).toMatchObject({ userId: "account-1", clientName: "Claude Code", refreshExpiresAt: new Date(end * 1000) });
    const { key } = await unseal(config.keys, "at", t.access_token);
    expect(await decryptTokens(String(key), row!.id, row!.tokens)).toMatchObject({ accessToken: "access-1", refreshToken: "refresh-0" });
    expect((await callTool(app, t.access_token, "list_recipes")).isError).toBe(false);
  });

  it("keeps the site and other connections of a returning user and updates the email", async () => {
    const opts: FakeOptions = {};
    const { browser, db } = setup(opts);
    await connect(browser, { site: "de-AT" });
    vi.unstubAllGlobals();
    fakeCookidoo({ idToken: { email: "new@example.com" } });
    await connect(browser, { site: "en-GB" });
    expect([...db.users.values()]).toMatchObject([{ email: "new@example.com", site: "de-AT" }]);
    expect(db.connections.size).toBe(2);
  });

  it("uses the typed email only when Cookidoo names none", async () => {
    const { browser, db } = setup({ idToken: null });
    await connect(browser, { email: ` ${fakeAccount.email} ` });
    expect([...db.users.values()]).toMatchObject([{ email: fakeAccount.email }]);
  });

  it("answers invalid_credentials, stores nothing and allows another try", async () => {
    const { browser, db, fake } = setup();
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const session = await start(browser);
    expect(await answer(await browser.login(session, { password: "wrong" }))).toEqual({ status: 401, body: { error: "invalid_credentials" } });
    expect([db.users.size, db.connections.size]).toEqual([0, 0]);
    expect(String(errors.mock.calls[0])).toMatch(/"stage":"credentials"/);
    expect((await browser.login(session)).status).toBe(200);
    expect(fake.calls.credentials).toBe(2);
  });

  it("answers cookidoo_unavailable for every other failure and names the stage in the log", async () => {
    const cases: Array<[FakeOptions, string]> = [
      [{ loginPageStatus: 403 }, "login-page"],
      [{ credentialsAnswer: () => new Response("blocked", { status: 403 }) }, "credentials"],
      [{ tokenBody: "<html>" }, "token"],
    ];
    for (const [opts, stage] of cases) {
      const { browser, db } = setup(opts);
      const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
      expect(await answer(await browser.login(await start(browser)))).toEqual({ status: 502, body: { error: "cookidoo_unavailable" } });
      expect(errors.mock.calls.flat().join()).toContain(`"stage":"${stage}"`);
      expect(db.connections.size).toBe(0);
      vi.restoreAllMocks();
    }
  });

  it("answers unavailable and contacts nobody when attempts cannot be counted", async () => {
    const { browser, db, fake } = setup();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const session = await start(browser);
    db.setUnavailable(true);
    expect(await answer(await browser.login(session))).toEqual({ status: 503, body: { error: "unavailable" } });
    expect(fake.fetchMock).not.toHaveBeenCalled();
    db.setUnavailable(false);
    expect((await browser.login(session)).status).toBe(200);
  });
});

describe("a login that Cookidoo accepted but the database did not save", () => {
  const UNAVAILABLE = { status: 503, body: { error: "unavailable" } };
  type Saving = "link" | "renewConnection" | "updateEmail";

  // The first call of `method` ends with `error`, before or after it was saved.
  function failing(method: Saving, error: Error, saves = false) {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let failed = false;
    return setup({}, (store) => ({
      ...store,
      [method]: async (...args: never[]) => {
        const save = () => (store[method] as (...args: never[]) => Promise<unknown>)(...args);
        if (failed) return save();
        failed = true;
        if (saves) await save();
        throw error;
      },
    }));
  }
  async function renewal(made: ReturnType<typeof setup>) {
    const visit = await visitor(made.app, (await connect(made.browser)).access_token);
    return { visit, session: await visit.openLogin("/account/login?renew=1") };
  }

  it("can be sent again with the same form", async () => {
    const first = failing("link", new DatabaseUnavailableError());
    const session = await start(first.browser);
    expect(await answer(await first.browser.login(session))).toEqual(UNAVAILABLE);
    expect((await first.browser.login(session)).status).toBe(200);
    expect(first.db.connections.size).toBe(1);

    const renewing = failing("renewConnection", new DatabaseUnavailableError());
    const again = await renewal(renewing);
    expect(await answer(await again.visit.login(again.session))).toEqual(UNAVAILABLE);
    expect((await again.visit.login(again.session)).status).toBe(200);

    const settings = failing("updateEmail", new DatabaseUnavailableError());
    await connect(settings.browser);
    const account = await settings.browser.openLogin("/account/login");
    expect(await answer(await settings.browser.login(account))).toEqual(UNAVAILABLE);
    expect((await settings.browser.login(account)).status).toBe(200);
  });

  it("keeps tokens of which nobody knows whether they were saved", async () => {
    for (const saves of [true, false]) {
      const { browser, db, fake } = failing("link", new DatabaseUnavailableError(), saves);
      expect(await answer(await browser.login(await start(browser)))).toEqual(UNAVAILABLE);
      expect(db.connections.size).toBe(saves ? 1 : 0);
      expect(fake.calls.revoke).toBe(0);
    }
    const made = failing("renewConnection", new DatabaseUnavailableError(), true);
    const { visit, session } = await renewal(made);
    expect(await answer(await visit.login(session))).toEqual(UNAVAILABLE);
    expect(made.fake.active).toContain("login-2");
  });

  it("revokes tokens that were certainly not saved", async () => {
    const refused = failing("link", new Error("refused by the database"));
    const session = await start(refused.browser);
    expect((await refused.browser.login(session)).status).toBe(500);
    expect([...refused.fake.active]).toEqual([]);
    expect((await refused.browser.login(session)).status).toBe(200);
    // For the settings page the tokens are never saved.
    const settings = failing("updateEmail", new DatabaseUnavailableError());
    await connect(settings.browser);
    expect((await settings.browser.login(await settings.browser.openLogin("/account/login"))).status).toBe(503);
    expect([...settings.fake.active]).toEqual(["refresh-0"]);
  });
});

describe("two logins at once", () => {
  it("each return to their own target", async () => {
    const { app, browser } = setup();
    const uri = "http://127.0.0.1:5000/callback";
    const web = await start(browser, { state: "one" });
    const local = await browser.openLogin(authorizePath(await clientId(app, [uri]), { redirect_uri: uri, state: "two" }));
    const account = await browser.openLogin("/account/login");
    const redirects = [];
    for (const session of [local, account, web]) redirects.push(String((await answer(await browser.login(session))).body.redirect));
    expect(redirects[0]).toMatch(/^http:\/\/127\.0\.0\.1:5000\/callback\?.*state=two/);
    expect(redirects[1]).toBe(`${BASE}/account/`);
    expect(redirects[2]).toMatch(new RegExp(`^${CALLBACK}\\?.*state=one`));
  });
});

describe("login limits", () => {
  const wrong = { password: "wrong" };
  const tries = async (count: number, next: (i: number) => Promise<Response>) => {
    const statuses = [];
    for (let i = 0; i < count; i++) statuses.push((await next(i)).status);
    return statuses;
  };
  async function silent(opts?: FakeOptions) {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const made = setup(opts);
    return { ...made, id: await clientId(made.app) };
  }

  it("stop the sixth login for one email, from any address, without contacting Cookidoo", async () => {
    const { app, db, fake, id } = await silent();
    const attempt = async (i: number, form = {}) => {
      const browser = new Browser(app, BASE, `198.51.100.${i}`);
      return browser.login(await browser.openLogin(authorizePath(id)), { ...wrong, ...form });
    };
    expect(await tries(5, attempt)).toEqual([401, 401, 401, 401, 401]);
    const res = await attempt(6, { email: "ME@example.com " });
    const { status, body } = await answer(res);
    expect(status).toBe(429);
    expect(body).toEqual({ error: "too_many_attempts", retry_after_s: expect.any(Number) });
    expect(body.retry_after_s).toBeGreaterThan(890);
    expect(body.retry_after_s).toBeLessThanOrEqual(900);
    expect(fake.calls.credentials).toBe(5);
    db.advance(901);
    expect((await attempt(7)).status).toBe(401);
  });

  it("stop the eleventh login from one address, whatever a client writes into other headers", async () => {
    const { app, fake, id } = await silent();
    const attempt = async (i: number, ip = "203.0.113.9") => {
      const browser = new Browser(app, BASE, ip);
      const session = await browser.openLogin(authorizePath(id));
      const forged = { "X-Real-IP": `10.0.0.${i}`, "X-Client-IP": `10.0.0.${i}`, Forwarded: `for=10.0.0.${i}` };
      return browser.post(session, { email: `user${i}@example.com`, password: "x", site: "de-DE" }, forged);
    };
    expect(await tries(11, attempt)).toEqual([...Array(10).fill(401), 429]);
    expect(fake.calls.credentials).toBe(10);
    // If a host only appended the real address, an invented one in front would change nothing.
    expect((await attempt(12, "10.1.1.1, 203.0.113.9")).status).toBe(429);
    expect((await attempt(13, "203.0.113.10")).status).toBe(401);
  });

  it("count the IPv6 addresses of one customer together", async () => {
    const { app, id } = await silent();
    const attempt = async (i: number, ip: string) => {
      const browser = new Browser(app, BASE, ip);
      return browser.login(await browser.openLogin(authorizePath(id)), { ...wrong, email: `user${i}@example.com` });
    };
    expect(await tries(10, (i) => attempt(i, `2001:db8:1:2:${i}::${i}`))).toEqual(Array(10).fill(401));
    expect((await attempt(11, "2001:0DB8:0001:0002::1")).status).toBe(429);
    expect((await attempt(12, "2001:db8:1:3::1")).status).toBe(401);
    expect((await attempt(13, "2001:db8::1:2")).status).toBe(401);
  });

  it("stop the whole server after 100 logins in an hour, also successful ones", async () => {
    const { app, db, fake, id } = await silent();
    const attempt = async (i: number) => {
      // Successful ones now and then; far enough apart for the limit per email.
      if (i % 10 === 0) db.advance(240);
      const browser = new Browser(app, BASE, `198.51.${i}.1`);
      return browser.login(await browser.openLogin(authorizePath(id)), i % 10 === 0 ? {} : { ...wrong, email: `user${i}@example.com` });
    };
    const statuses = await tries(100, attempt);
    expect(statuses.filter((s) => s === 200)).toHaveLength(10);
    expect(statuses.filter((s) => s === 401)).toHaveLength(90);
    expect((await attempt(101)).status).toBe(429);
    expect(fake.calls.credentials).toBe(100);
  });
});

describe("login again (renew)", () => {
  async function renewal() {
    const made = setup();
    const t = await connect(made.browser);
    const visit = await visitor(made.app, t.access_token);
    return { ...made, t, visit, session: await visit.openLogin("/account/login?renew=1"), row: [...made.db.connections.values()][0]! };
  }

  it("replaces the tokens of the same connection, and the AI client goes on without a new sign-in", async () => {
    const { app, config, db, t, visit, session, row } = await renewal();
    row.refreshExpiresAt = new Date(0);
    expect(await answer(await visit.login(session))).toEqual({ status: 200, body: { redirect: `${BASE}/account/` } });
    expect(db.connections.size).toBe(1);
    const { key } = await unseal(config.keys, "at", t.access_token);
    expect(await decryptTokens(String(key), row.id, row.tokens)).toMatchObject({ refreshToken: "login-2" });
    expect((await callTool(app, t.access_token, "list_recipes")).isError).toBe(false);
    const settings = (await answer(await visit.request("/account/session"))).body;
    expect(settings.connections).toMatchObject([{ id: row.id, status: "active", current: true }]);
  });

  it("answers different_account, revokes the new tokens, changes nothing and allows another try", async () => {
    const { db, fake, visit, session, row } = await renewal();
    const before = structuredClone(row);
    expect(await answer(await visit.login(session, otherAccount))).toEqual({ status: 409, body: { error: "different_account" } });
    expect(row).toEqual(before);
    expect([...db.users.keys()]).toEqual(["account-1"]);
    expect([...fake.active]).toEqual(["refresh-0"]);
    expect((await visit.login(session)).status).toBe(200);
  });

  it("answers request_expired when the connection was removed meanwhile, and revokes the new tokens", async () => {
    const { db, fake, visit, session, row } = await renewal();
    await db.store.disconnect("account-1", row.id);
    fake.active.delete("refresh-0");
    expect(await answer(await visit.login(session))).toEqual({ status: 410, body: { error: "request_expired" } });
    expect([...fake.active]).toEqual([]);
    expect(db.connections.size).toBe(0);
  });

  it("is an ordinary login without the key of the connection", async () => {
    const { app, db, visit, row } = await renewal();
    const purpose = async (browser: Browser) => (await answer(await browser.request(await browser.openLogin("/account/login?renew=1")))).body.purpose;
    expect(await purpose(visit)).toBe("renew");
    expect(await purpose(new Browser(app))).toBe("account");
    const loggedIn = new Browser(app);
    await loggedIn.login(await loggedIn.openLogin("/account/login"));
    expect(await purpose(loggedIn)).toBe("account");
    await db.store.disconnect("account-1", row.id);
    expect(await purpose(visit)).toBe("account");
  });
});

describe("login for the settings page (account)", () => {
  it("leads to the settings, never to a code, and keeps no tokens", async () => {
    const { app, browser, db, fake } = setup();
    await connect(browser);
    const visit = new Browser(app);
    const { status, body } = await answer(await visit.login(await visit.openLogin("/account/login")));
    expect([status, body]).toEqual([200, { redirect: `${BASE}/account/` }]);
    expect(db.connections.size).toBe(1);
    expect([...fake.active]).toEqual(["refresh-0"]);
    const settings = (await answer(await visit.request("/account/session"))).body;
    expect(settings).toMatchObject({ email: "stored@example.com", connections: [{ current: false }] });
    // The cookie of this login brings no code even if somebody asks for one.
    const res = await token(app, { grant_type: "authorization_code", code: [...visit.cookies.values()][0]!.value, code_verifier: verifier, client_id: "x", redirect_uri: CALLBACK });
    expect(await res.json()).toMatchObject({ error: "invalid_grant" });
  });

  it("answers nothing_stored to an unknown account, creates nothing and revokes the tokens", async () => {
    const { browser, db, fake } = setup();
    expect(await answer(await browser.login(await browser.openLogin("/account/login")))).toEqual({ status: 404, body: { error: "nothing_stored" } });
    expect([db.users.size, db.connections.size]).toEqual([0, 0]);
    expect([...fake.active]).toEqual([]);
    expect((await browser.request("/account/session")).status).toBe(401);
  });

  it("goes on when the revocation fails", async () => {
    const { browser, app } = setup({ revoke: () => new Response("down", { status: 500 }) });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await connect(browser);
    const visit = new Browser(app);
    expect((await visit.login(await visit.openLogin("/account/login"))).status).toBe(200);
  });
});
