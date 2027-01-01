import { inspect } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeAccount, fakeCookidoo, type FakeOptions } from "../../test/support/fake-cookidoo.js";
import { discoverEndpoints, introspectRefreshToken, refreshTokenEnd, refreshTokens, revokeRefreshToken } from "./auth.js";
import { CookidooClient } from "./client.js";
import { CookidooError, InvalidCredentialsError, RefreshRefusedError } from "./errors.js";
import { loginToCookidoo } from "./login.js";
import { findSite, SITES } from "./sites.js";

const { email, password } = fakeAccount;
const site = SITES[0]!;

async function login(opts: FakeOptions = {}, typed: Partial<{ email: string; password: string }> = {}) {
  const fake = fakeCookidoo(opts);
  const oidc = await discoverEndpoints();
  return { fake, oidc, result: await loginToCookidoo(oidc, { email, password, site, ...typed }).catch((e: unknown) => e) };
}

const redirectTo = (location: string) => () => new Response(null, { status: 302, headers: { Location: location } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("login", () => {
  it("returns tokens, account id and the email from the ID token", async () => {
    const { result } = await login();
    expect(result).toEqual({ accessToken: "access-1", refreshToken: "refresh-0", expiresAt: expect.any(Number), accountId: "account-1", email: "stored@example.com" });
  });

  it("sends the country and language of the site", async () => {
    const fake = fakeCookidoo();
    await loginToCookidoo(await discoverEndpoints(), { email, password, site: findSite("en-GB")! });
    const authorize = fake.fetchMock.mock.calls.map(([u]) => new URL(String(u))).find((u) => u.pathname === "/authz-srv/authz")!;
    expect([authorize.searchParams.get("market"), authorize.searchParams.get("ui_locales")]).toEqual(["gb", "en-GB"]);
  });

  it("takes the account id from the response when there is no ID token, and never the typed email", async () => {
    expect((await login({ idToken: null })).result).toMatchObject({ accountId: "account-1", email: undefined });
  });

  it("refuses an ID token that does not belong to this login", async () => {
    const wrong: FakeOptions[] = [
      { idToken: { iss: "https://evil.example" } },
      { idToken: { aud: "other-client" } },
      { idToken: { exp: 1 } },
      { idToken: { sub: "account-2" } },
      { tokenFields: { id_token: "not-a-jwt" } },
      { idToken: null, tokenFields: { sub: undefined } },
    ];
    for (const opts of wrong) expect((await login(opts)).result, JSON.stringify(opts)).toMatchObject({ name: "CookidooError", stage: "token" });
  });

  it("names the stage when the token answer is not JSON", async () => {
    const { result } = await login({ tokenBody: "<html>Just a moment…</html>" });
    expect(result).toMatchObject({ stage: "token", message: expect.stringContaining("something other than JSON") });
  });

  it("refuses a login page on an unexpected host", async () => {
    fakeCookidoo();
    const oidc = await discoverEndpoints();
    vi.stubGlobal("fetch", async () => new Response(null, { status: 302, headers: { Location: "https://evil.example/login" } }));
    await expect(loginToCookidoo(oidc, { email, password, site })).rejects.toMatchObject({ stage: "login-page" });
  });

  it("names a wrong password as such", async () => {
    const { result, fake } = await login({}, { password: "wrong" });
    expect(result).toBeInstanceOf(InvalidCredentialsError);
    expect(fake.calls).toMatchObject({ credentials: 1, codeGrant: 0 });
  });

  it("counts the plain login page after the credentials as wrong credentials", async () => {
    for (const credentialsAnswer of [() => new Response("Login"), redirectTo("https://eu.login.vorwerk.com/ciam/login?view_type=login")]) {
      expect((await login({ credentialsAnswer })).result).toBeInstanceOf(InvalidCredentialsError);
    }
  });

  it("keeps a blocked or failing login apart from a wrong password", async () => {
    const answers: Array<[() => Response, RegExp]> = [
      [() => new Response("blocked", { status: 403 }), /blocked or failed/],
      [() => new Response("slow down", { status: 429 }), /blocked or failed/],
      [() => new Response("down", { status: 503 }), /blocked or failed/],
      [() => new Response("Just a moment", { headers: { "cf-mitigated": "challenge" } }), /blocked or failed/],
      [redirectTo("https://eu.login.vorwerk.com/ciam/login?error=account_locked"), /account_locked/],
      [redirectTo("https://eu.login.vorwerk.com/ciam/consent?username=me"), /further step/],
      [redirectTo("https://evil.example/login"), /unexpected host: https:\/\/evil\.example$/],
      [redirectTo("com.vorwerk.cookidoo://code-grant?code=c&state=other"), /state mismatch/],
    ];
    for (const [credentialsAnswer, message] of answers) {
      const { result } = await login({ credentialsAnswer });
      expect(result).toBeInstanceOf(CookidooError);
      expect(result).not.toBeInstanceOf(InvalidCredentialsError);
      expect(result).toMatchObject({ stage: "credentials", message: expect.stringMatching(message) });
    }
    expect((await login({ loginPageStatus: 403 })).result).toMatchObject({ stage: "login-page", status: 403 });
  });

  it("reports an unreachable Cookidoo with its stage", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed", { cause: Object.assign(new Error("x"), { code: "ECONNREFUSED" }) });
    });
    await expect(discoverEndpoints()).rejects.toMatchObject({ stage: "discovery", status: 0, message: expect.stringContaining("ECONNREFUSED") });
  });

  it("stops before the function runs out of time", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const timeouts = vi.spyOn(AbortSignal, "timeout");
    // Every hop takes 15 s here, so later ones get only what is left of the 35 s.
    fakeCookidoo();
    const original = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      vi.setSystemTime(Date.now() + 15_000);
      return original(input, init);
    });
    await loginToCookidoo(await discoverEndpoints(), { email, password, site });
    expect(timeouts.mock.calls.map(([ms]) => ms)).toEqual([10_000, 10_000, 10_000, 5_000, 1]);
  });

  it("keeps password and email out of errors and logs", async () => {
    const logs = (["log", "warn", "error"] as const).map((level) => vi.spyOn(console, level));
    const secret = "pa ss+Wörd&1";
    const typed = "someone@example.com";
    const echo = `username=${encodeURIComponent(typed)}&password=${encodeURIComponent(secret)}`;
    const cases: FakeOptions[] = [
      {},
      { credentialsAnswer: () => new Response(echo, { status: 500 }) },
      { credentialsAnswer: redirectTo(`https://eu.login.vorwerk.com/ciam/login?error=${encodeURIComponent(secret)}&${echo}`) },
      { credentialsAnswer: redirectTo(`https://eu.login.vorwerk.com/ciam/other?${echo}`) },
      { credentialsAnswer: redirectTo(`https://evil.example/?${echo}`) },
      { credentialsAnswer: redirectTo(`https://[broken/?${echo}`) },
    ];
    for (const opts of cases) {
      const { result } = await login(opts, { email: typed, password: secret });
      expect(result).toBeInstanceOf(CookidooError);
      const seen = inspect(result, { depth: 10, showHidden: true });
      for (const form of [secret, encodeURIComponent(secret), typed, encodeURIComponent(typed)]) expect(seen).not.toContain(form);
    }
    expect(logs.flatMap((l) => l.mock.calls)).toEqual([]);
  });
});

describe("token endpoints", () => {
  it("only uses endpoints on the CIAM host", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ authorization_endpoint: "https://ciam.prod.cookidoo.vorwerk-digital.com/a", token_endpoint: "https://ciam.prod.cookidoo.vorwerk-digital.com.evil.example/t" }));
    await expect(discoverEndpoints()).rejects.toMatchObject({ stage: "discovery" });
  });

  it("refreshes, and keeps the old refresh token when none comes back", async () => {
    fakeCookidoo();
    const oidc = await discoverEndpoints();
    expect(await refreshTokens(oidc, "old")).toEqual({ accessToken: "access-1", refreshToken: "refresh-1", expiresAt: expect.any(Number) });
    fakeCookidoo({ rotateRefresh: false });
    expect(await refreshTokens(oidc, "old")).toMatchObject({ refreshToken: "old" });
  });

  it("keeps a refused refresh token apart from an outage", async () => {
    fakeCookidoo();
    const oidc = await discoverEndpoints();
    const refresh = (opts: FakeOptions) => {
      fakeCookidoo(opts);
      return refreshTokens(oidc, "old").catch((e: unknown) => e);
    };
    expect(await refresh({ refreshOk: false })).toBeInstanceOf(RefreshRefusedError);
    const html = "<html>Checking your browser</html>";
    for (const opts of [
      ...[503, 429, 403].map((refreshStatus) => ({ refreshStatus })),
      { refreshStatus: 401, refreshBody: '{"error":"invalid_client"}' },
      // From a proxy or bot check, not from Cookidoo's token service.
      ...[400, 401].flatMap((refreshStatus) => [html, "", "{}", '{"error":{"code":1}}'].map((refreshBody) => ({ refreshStatus, refreshBody }))),
    ]) {
      const error = await refresh(opts);
      expect(error).toMatchObject({ name: "CookidooError", stage: "refresh", status: opts.refreshStatus });
    }
    vi.stubGlobal("fetch", async () => {
      throw new DOMException("timeout", "TimeoutError");
    });
    expect(await refreshTokens(oidc, "old").catch((e: unknown) => e)).toMatchObject({ name: "CookidooError", stage: "refresh", status: 0 });
  });

  it("reads the end of a refresh token and falls back to 30 days", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: 1_800_000_000_000 });
    const days30 = Date.now() + 30 * 24 * 3600_000;
    fakeCookidoo({ introspect: () => Response.json({ active: true, exp: 1_800_000_100 }) });
    const oidc = await discoverEndpoints();
    expect(await introspectRefreshToken(oidc, "r")).toBe(1_800_000_100_000);
    expect(await refreshTokenEnd(oidc, "r")).toBe(1_800_000_100_000);

    fakeCookidoo({ introspect: () => Response.json({ active: false }) });
    expect(await introspectRefreshToken(oidc, "r")).toBeUndefined();

    for (const introspect of [() => new Response("down", { status: 503 }), () => new Response("<html>"), () => Response.json({ active: true })]) {
      fakeCookidoo({ introspect });
      await expect(introspectRefreshToken(oidc, "r")).rejects.toMatchObject({ stage: "introspect" });
      expect(await refreshTokenEnd(oidc, "r")).toBe(days30);
    }
  });

  it("revokes the refresh token and reports a failure", async () => {
    const fake = fakeCookidoo();
    const oidc = await discoverEndpoints();
    await revokeRefreshToken(oidc, "refresh-9");
    const call = fake.fetchMock.mock.calls.at(-1)!;
    expect(Object.fromEntries(new URLSearchParams(String(call[1]?.body)))).toEqual({ token: "refresh-9", token_type_hint: "refresh_token", client_id: "mobile-android" });
    fakeCookidoo({ revoke: () => new Response("down", { status: 500 }) });
    await expect(revokeRefreshToken(oidc, "refresh-9")).rejects.toMatchObject({ stage: "revoke", status: 500 });
  });
});

describe("client with its own token source", () => {
  it("uses the site's host and asks for another token after a 401", async () => {
    const fake = fakeCookidoo({ api: (req) => (req.headers.get("authorization") === "Bearer access-1" ? new Response("expired", { status: 401 }) : Response.json({ items: [] })) });
    const asked: Array<string | undefined> = [];
    const source = { accessToken: async (rejected?: string) => (asked.push(rejected), rejected ? "access-2" : "access-1") };
    await new CookidooClient(findSite("en-GB")!, source).listRecipes();
    expect(asked).toEqual([undefined, "access-1"]);
    expect(String(fake.fetchMock.mock.calls.at(-1)![0])).toBe("https://cookidoo.co.uk/created-recipes/en-GB");
    expect(fake.calls.credentials).toBe(0);
  });

  it("offers the sites of the contract, each with an id that is its locale", () => {
    expect(SITES.map((s) => [s.id, s.host])).toEqual([["de-DE", "cookidoo.de"], ["de-AT", "cookidoo.at"], ["de-CH", "cookidoo.ch"], ["en-GB", "cookidoo.co.uk"]]);
    expect(SITES.every((s) => s.id === s.locale)).toBe(true);
    expect(findSite("fr-FR")).toBeUndefined();
  });
});
