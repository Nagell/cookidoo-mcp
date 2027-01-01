import { createHash } from "node:crypto";
import { UnsecuredJWT } from "jose";
import { vi } from "vitest";

const CIAM = "https://ciam.prod.cookidoo.vorwerk-digital.com";
// The account the fake accepts, in the shape of the config.
export const fakeAccount = { email: "me@example.com", password: "s3cret-pass", country: "de", locale: "de-DE" };

export interface FakeOptions {
  loginPageStatus?: number;
  credentialsAccepted?: boolean;
  // Replaces the answer to the credentials POST.
  credentialsAnswer?: () => Response;
  // Claims that replace or add to the ID token's; null leaves the ID token out.
  idToken?: Record<string, unknown> | null;
  // Extra or replaced fields of the token response after a login.
  tokenFields?: Record<string, unknown>;
  expiresIn?: number;
  refreshOk?: boolean;
  refreshStatus?: number;
  refreshBody?: string;
  tokenBody?: string;
  introspect?: () => Response;
  revoke?: () => Response;
  rotateRefresh?: boolean;
  api?: (req: Request, call: number) => Response | Promise<Response>;
  cloudinary?: (req: Request) => Response | Promise<Response>;
}

// A fake CIAM + Cookidoo API behind a stubbed fetch (undo with vi.unstubAllGlobals). Counts calls per kind.
export function fakeCookidoo(opts: FakeOptions = {}) {
  const calls = { discovery: 0, loginPage: 0, credentials: 0, codeGrant: 0, refresh: 0, introspect: 0, revoke: 0, api: 0 };
  const refreshTokensSeen: string[] = [];
  let state = "";
  let challenge = "";
  let refreshCounter = 0;

  const tokenResponse = (refresh: string | undefined, extra: Record<string, unknown> = {}) =>
    Response.json({ access_token: `access-${calls.codeGrant + calls.refresh}`, expires_in: opts.expiresIn ?? 43200, ...(refresh ? { refresh_token: refresh } : {}), ...extra });
  const identity = () => {
    const claims = { iss: CIAM, aud: "mobile-android", sub: "account-1", email: "stored@example.com", exp: Math.floor(Date.now() / 1000) + 3600, ...opts.idToken };
    return { sub: "account-1", ...(opts.idToken === null ? {} : { id_token: new UnsecuredJWT(claims).encode() }), ...opts.tokenFields };
  };

  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (url.href === `${CIAM}/.well-known/openid-configuration`) {
      calls.discovery++;
      return Response.json({ authorization_endpoint: `${CIAM}/authz-srv/authz`, token_endpoint: `${CIAM}/token-srv/token`, introspection_endpoint: `${CIAM}/token-srv/introspect`, revocation_endpoint: `${CIAM}/token-srv/revoke` });
    }
    if (url.pathname === "/authz-srv/authz") {
      // The app-style login: public client mobile-android, PKCE S256, app redirect URI.
      const q = url.searchParams;
      if (q.get("client_id") !== "mobile-android" || q.get("code_challenge_method") !== "S256" || q.get("redirect_uri") !== "com.vorwerk.cookidoo://code-grant") {
        return new Response("bad authorize request", { status: 400 });
      }
      state = q.get("state") ?? "";
      challenge = q.get("code_challenge") ?? "";
      return new Response(null, { status: 302, headers: { Location: "https://eu.login.vorwerk.com/ciam/login", "Set-Cookie": "cidaas_sid=abc; Path=/" } });
    }
    if (url.href === "https://eu.login.vorwerk.com/ciam/login") {
      calls.loginPage++;
      const status = opts.loginPageStatus ?? 200;
      return new Response(status === 200 ? '<form><input type="hidden" name="requestId" value="req-123"></form>' : "blocked", { status });
    }
    if (url.href === `${CIAM}/login-srv/login`) {
      calls.credentials++;
      const form = new URLSearchParams(await req.text());
      if (opts.credentialsAnswer) return opts.credentialsAnswer();
      if (opts.credentialsAccepted === false || req.method !== "POST" || form.get("requestId") !== "req-123" || form.get("username") !== fakeAccount.email || form.get("password") !== fakeAccount.password) {
        // As measured with an invented account on 2027-01-01.
        const query = new URLSearchParams({ error: "invalid_username_password", username: form.get("username") ?? "", error_description: "Given username or password is invalid", view_type: "login", requestId: "req-123", market: "de" });
        return new Response(null, { status: 302, headers: { Location: `https://eu.login.vorwerk.com/ciam/login?${query}` } });
      }
      return new Response(null, { status: 302, headers: { Location: `com.vorwerk.cookidoo://code-grant?code=code-1&state=${state}` } });
    }
    if (url.href === `${CIAM}/token-srv/token`) {
      const form = new URLSearchParams(await req.text());
      if (form.get("grant_type") === "authorization_code") {
        calls.codeGrant++;
        // The code from the redirect, and a verifier that matches the challenge from /authorize.
        const verifier = form.get("code_verifier") ?? "";
        const matches = createHash("sha256").update(verifier).digest("base64url") === challenge;
        if (form.get("code") !== "code-1" || !matches || form.get("client_id") !== "mobile-android") return new Response("invalid_grant", { status: 400 });
        if (opts.tokenBody !== undefined) return new Response(opts.tokenBody, { status: 200 });
        return tokenResponse("refresh-0", identity());
      }
      calls.refresh++;
      refreshTokensSeen.push(form.get("refresh_token") ?? "");
      if (opts.refreshOk === false) return Response.json({ code: "", error: "invalid_grant", error_description: "invalid refresh_token or revoked or renewed" }, { status: 400 });
      if (opts.refreshStatus) return new Response(opts.refreshBody ?? "unavailable", { status: opts.refreshStatus });
      refreshCounter++;
      return tokenResponse(opts.rotateRefresh === false ? undefined : `refresh-${refreshCounter}`);
    }
    if (url.href === `${CIAM}/token-srv/introspect`) {
      calls.introspect++;
      return opts.introspect?.() ?? Response.json({ active: true, exp: Math.floor(Date.now() / 1000) + 2592000 });
    }
    if (url.href === `${CIAM}/token-srv/revoke`) {
      calls.revoke++;
      return opts.revoke?.() ?? new Response("OK");
    }
    if (/^cookidoo\.(de|at|ch|co\.uk)$/.test(url.host)) {
      calls.api++;
      // Only the bearer token from the login works.
      if (!/^Bearer access-\d+$/.test(req.headers.get("authorization") ?? "")) return new Response("no token", { status: 401 });
      if (opts.api) return opts.api(req, calls.api);
      return Response.json({ recipeId: "r1", recipeContent: { name: "Test" }, items: [] });
    }
    if (url.host === "api-eu.cloudinary.com" && opts.cloudinary) return opts.cloudinary(req);
    throw new Error(`unexpected fetch ${url.href}`);
  });

  vi.stubGlobal("fetch", fetchMock);
  return { calls, refreshTokensSeen, fetchMock };
}
