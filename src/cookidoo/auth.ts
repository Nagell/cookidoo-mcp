// Cookidoo's token endpoints (CIAM): discovery, refresh, revocation and introspection.
// Nothing is remembered here: the caller keeps the discovery answer and the tokens.

import {
  CIAM_BASE_URL,
  LOGIN_TIMEOUT_MS,
  LOGIN_USER_AGENT,
  OAUTH_CLIENT_ID,
  OIDC_DISCOVERY_URL,
  REFRESH_TOKEN_TTL_MS,
  SIDE_CALL_TIMEOUT_MS,
} from "../constants/cookidoo.js";
import { CookidooError, fetchText, logCookidooFailure, parseJson, RefreshRefusedError, type LoginStage } from "./errors.js";
import { asRecord, snippet } from "./normalize.js";

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  // End of the access token, in milliseconds since 1970.
  expiresAt: number;
}

export interface OidcEndpoints {
  authorization: string;
  token: string;
  revocation: string | undefined;
  introspection: string | undefined;
}

// The endpoints from the discovery document. They hold no user data, so an instance may keep them.
export async function discoverEndpoints(timeoutMs = LOGIN_TIMEOUT_MS): Promise<OidcEndpoints> {
  // redirect: "manual" here and on the token calls: a redirect is a failure, never followed.
  const { res, text } = await fetchText(OIDC_DISCOVERY_URL, { headers: { "User-Agent": LOGIN_USER_AGENT }, redirect: "manual" }, timeoutMs, "discovery", "OIDC discovery");
  if (!res.ok) throw new CookidooError("discovery", res.status, "OIDC discovery failed", snippet(text));
  const json = asRecord(parseJson(text, res.status, "discovery", "OIDC discovery")) ?? {};
  // Passwords and tokens go to these addresses, so they must be on the CIAM host.
  const endpoint = (name: string) => {
    const value = json[name];
    return typeof value === "string" && value.startsWith(`${CIAM_BASE_URL}/`) ? value : undefined;
  };
  const authorization = endpoint("authorization_endpoint");
  const token = endpoint("token_endpoint");
  if (!authorization || !token) throw new CookidooError("discovery", res.status, "OIDC discovery document is missing endpoints");
  return { authorization, token, revocation: endpoint("revocation_endpoint"), introspection: endpoint("introspection_endpoint") };
}

// Gives the endpoints, asking Cookidoo only the first time. One per instance is enough.
export type EndpointSource = (timeoutMs?: number) => Promise<OidcEndpoints>;

export function keepEndpoints(): EndpointSource {
  let kept: OidcEndpoints | undefined;
  return async (timeoutMs) => (kept ??= await discoverEndpoints(timeoutMs));
}

// One form POST as the public app client. Errors never carry the body, which may hold tokens.
export async function postForm(url: string, form: Record<string, string>, stage: LoginStage, what: string, timeoutMs = LOGIN_TIMEOUT_MS): Promise<{ status: number; ok: boolean; json: () => Record<string, unknown> }> {
  const { res, text } = await fetchText(url, {
    method: "POST",
    redirect: "manual",
    headers: { "User-Agent": LOGIN_USER_AGENT, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...form, client_id: OAUTH_CLIENT_ID }).toString(),
  }, timeoutMs, stage, what);
  const json = () => {
    try {
      return asRecord(JSON.parse(text)) ?? {};
    } catch {
      throw new CookidooError(stage, res.status, `${what} answered with something other than JSON`);
    }
  };
  return { status: res.status, ok: res.ok, json };
}

// Access token and end from a token response. Without expires_in, assume 12 hours (43200 s).
export function readTokens(json: Record<string, unknown>, stage: LoginStage, previousRefreshToken?: string): Tokens {
  const accessToken = json.access_token;
  // A refresh response may omit the refresh token: keep the previous one.
  const refreshToken = typeof json.refresh_token === "string" ? json.refresh_token : previousRefreshToken;
  if (typeof accessToken !== "string" || !refreshToken) throw new CookidooError(stage, 200, "Unexpected token response");
  const expiresIn = typeof json.expires_in === "number" ? json.expires_in : 43200;
  return { accessToken, refreshToken, expiresAt: Date.now() + expiresIn * 1000 };
}

// New tokens for a refresh token, which Cookidoo replaces: save them before using them.
// RefreshRefusedError means the refresh token is dead. Any other error (timeout, 5xx, a bot
// check) says nothing about it, so the caller keeps its tokens.
export async function refreshTokens(oidc: OidcEndpoints, refreshToken: string): Promise<Tokens> {
  const answer = await postForm(oidc.token, { grant_type: "refresh_token", refresh_token: refreshToken }, "refresh", "The token refresh");
  if (answer.ok) return readTokens(answer.json(), "refresh", refreshToken);
  if (answer.status === 400 || answer.status === 401) {
    // Another code, such as invalid_client, is about this server and not about the user's login.
    const code = errorCode(answer.json);
    if (code === undefined || code === "invalid_grant") throw new RefreshRefusedError(answer.status);
    throw new CookidooError("refresh", answer.status, `Token refresh failed (${code})`);
  }
  throw new CookidooError("refresh", answer.status, "Token refresh failed");
}

// Ends a refresh token at Cookidoo. Access tokens already issued work until they expire.
export async function revokeRefreshToken(oidc: OidcEndpoints, refreshToken: string): Promise<void> {
  if (!oidc.revocation) throw new CookidooError("revoke", 0, "Cookidoo offers no revocation endpoint");
  const answer = await postForm(oidc.revocation, { token: refreshToken, token_type_hint: "refresh_token" }, "revoke", "The token revocation", SIDE_CALL_TIMEOUT_MS);
  if (!answer.ok) throw new CookidooError("revoke", answer.status, "Token revocation failed");
}

// Revokes a token nobody will keep. Returns whether Cookidoo confirmed it: a failure is only
// logged, because the copy here is dropped either way and then expires at Cookidoo by itself.
export async function tryRevoke(endpoints: EndpointSource, refreshToken: string): Promise<boolean> {
  try {
    await revokeRefreshToken(await endpoints(SIDE_CALL_TIMEOUT_MS), refreshToken);
    return true;
  } catch (e) {
    logCookidooFailure("revoke", e);
    return false;
  }
}

// When a refresh token ends, in milliseconds since 1970; undefined when Cookidoo calls it inactive.
export async function introspectRefreshToken(oidc: OidcEndpoints, refreshToken: string): Promise<number | undefined> {
  if (!oidc.introspection) throw new CookidooError("introspect", 0, "Cookidoo offers no introspection endpoint");
  const answer = await postForm(oidc.introspection, { token: refreshToken, token_type_hint: "refresh_token" }, "introspect", "The token introspection", SIDE_CALL_TIMEOUT_MS);
  if (!answer.ok) throw new CookidooError("introspect", answer.status, "Token introspection failed");
  const { active, exp } = answer.json();
  if (active === false) return undefined;
  if (typeof exp !== "number") throw new CookidooError("introspect", answer.status, "Token introspection returned no end");
  return exp * 1000;
}

// The end of a refresh token that was just issued. Never fails: without a usable answer it is
// 30 days from now, because a failed introspection must not undo a login or refresh.
export async function refreshTokenEnd(oidc: OidcEndpoints, refreshToken: string): Promise<number> {
  const end = await introspectRefreshToken(oidc, refreshToken).catch(() => undefined);
  return end ?? Date.now() + REFRESH_TOKEN_TTL_MS;
}

// The OAuth error code of a refusal, if the answer has one.
function errorCode(json: () => Record<string, unknown>): string | undefined {
  try {
    return safeCode(json().error);
  } catch {
    return undefined;
  }
}

// An error code that is safe to put into a message: a short word, nothing a user typed.
export const safeCode = (value: unknown) => (typeof value === "string" && /^[a-z_]{1,60}$/.test(value) ? value : undefined);
