// Cookidoo login as the Android app does it (CIAM, PKCE): email and password in, tokens out.
// Login flow follows miaucl/cookidoo-api (MIT, https://github.com/miaucl/cookidoo-api).

import { createHash, randomBytes } from "node:crypto";
import { decodeJwt, type JWTPayload } from "jose";
import {
  CIAM_BASE_URL,
  CIAM_LOGIN_SRV_URL,
  ID_TOKEN_CLOCK_SKEW_MS,
  LOGIN_TIMEOUT_MS,
  LOGIN_TOTAL_TIMEOUT_MS,
  LOGIN_USER_AGENT,
  MAX_REDIRECTS,
  OAUTH_CLIENT_ID,
  OAUTH_REDIRECT_URI,
  OAUTH_SCOPE,
} from "../constants/cookidoo.js";
import { postForm, readTokens, safeCode, type OidcEndpoints, type Tokens } from "./auth.js";
import { CookidooError, fetchText, InvalidCredentialsError, type LoginStage } from "./errors.js";
import { snippet } from "./normalize.js";
import type { SiteAddress } from "./sites.js";

export interface Credentials {
  email: string;
  password: string;
  site: Pick<SiteAddress, "country" | "locale">;
}

export interface CookidooLogin extends Tokens {
  // Cookidoo's account id (`sub`), which identifies the user.
  accountId: string;
  // From the ID token, not what the user typed; undefined when the ID token has none.
  email: string | undefined;
}

// Minimal cookie jar: name=value per host, enough for the CIAM redirect chain.
class CookieJar {
  private readonly hosts = new Map<string, Map<string, string>>();

  store(url: string, res: Response): void {
    const host = new URL(url).host;
    const jar = this.hosts.get(host) ?? new Map<string, string>();
    for (const cookie of res.headers.getSetCookie()) {
      const pair = cookie.split(";", 1)[0] ?? "";
      const eq = pair.indexOf("=");
      if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
    this.hosts.set(host, jar);
  }

  header(url: string): string {
    const jar = this.hosts.get(new URL(url).host);
    return jar ? [...jar].map(([k, v]) => `${k}=${v}`).join("; ") : "";
  }
}

// The CIAM login form carries a requestId the credentials POST must send back.
function extractRequestId(html: string): string | undefined {
  const match =
    /<input[^>]*name=["']requestId["'][^>]*value=["']([^"']+)["']/i.exec(html) ??
    /<input[^>]*value=["']([0-9a-f-]{36})["'][^>]*name=["']requestId["']/i.exec(html);
  return match?.[1];
}

// One login. InvalidCredentialsError means Cookidoo refused email or password; any other
// CookidooError means it did not answer or blocked the login, and names the stage.
// The password is only in the one request to Cookidoo: never in an error, a log or a property.
export async function loginToCookidoo(oidc: OidcEndpoints, { email, password, site }: Credentials, totalMs = LOGIN_TOTAL_TIMEOUT_MS): Promise<CookidooLogin> {
  // All steps together stay below the time a request may run, so the caller can still answer.
  const deadline = Date.now() + totalMs;
  const timeLeft = () => Math.min(LOGIN_TIMEOUT_MS, Math.max(1, deadline - Date.now()));
  // fetch keeps no cookies across redirects, so the login follows each hop by hand
  // (redirect: "manual") and carries the CIAM session cookies per host in this jar.
  // Every hop of the login page and credentials chain is pinned to the expected hosts
  // (assertLoginPageOrigin, and the CIAM check after the credentials).
  const jar = new CookieJar();
  const verifier = randomBytes(48).toString("base64url");
  const state = randomBytes(12).toString("base64url");

  const authorize = new URL(oidc.authorization);
  authorize.search = new URLSearchParams({
    response_type: "code",
    client_id: OAUTH_CLIENT_ID,
    redirect_uri: OAUTH_REDIRECT_URI,
    market: site.country,
    scope: OAUTH_SCOPE,
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    ui_locales: site.locale,
  }).toString();

  // Reach the CIAM login form, following redirects and keeping cookies.
  let url = authorize.toString();
  let page: { res: Response; text: string } | undefined;
  for (let i = 0; i < MAX_REDIRECTS; i++) {
    const answer = await fetchText(url, { redirect: "manual", headers: { "User-Agent": LOGIN_USER_AGENT, Cookie: jar.header(url) } }, timeLeft(), "login-page", "The CIAM login page");
    jar.store(url, answer.res);
    const location = redirectTarget(answer.res, url, "login-page");
    if (!location) {
      page = answer;
      break;
    }
    url = new URL(location, url).toString();
    assertLoginPageOrigin(url);
  }
  if (!page || page.res.status !== 200) {
    throw new CookidooError("login-page", page?.res.status ?? 0, "Could not reach the CIAM login page", page ? snippet(page.text) : undefined);
  }
  const requestId = extractRequestId(page.text);
  if (!requestId) throw new CookidooError("login-page", 200, "Could not find requestId on the login page");
  const loginPage = new URL(url);

  // Submit credentials and follow the redirect chain until the app redirect URI.
  url = CIAM_LOGIN_SRV_URL;
  let form: string | undefined = new URLSearchParams({ requestId, username: email, password }).toString();
  let code: string | undefined;
  for (let i = 0; i < MAX_REDIRECTS && !code; i++) {
    const headers: Record<string, string> = { "User-Agent": LOGIN_USER_AGENT, Cookie: jar.header(url) };
    if (form) headers["Content-Type"] = "application/x-www-form-urlencoded";
    const { res } = await fetchText(url, { method: form ? "POST" : "GET", headers, body: form, redirect: "manual" }, timeLeft(), "credentials", "The CIAM login");
    form = undefined;
    jar.store(url, res);
    const location = redirectTarget(res, url, "credentials");
    if (location?.startsWith(OAUTH_REDIRECT_URI)) {
      const query = new URL(location).searchParams;
      if (query.get("state") !== state) throw new CookidooError("credentials", res.status, "OAuth state mismatch");
      code = query.get("code") ?? undefined;
      if (!code) throw new CookidooError("credentials", res.status, "Login returned no authorization code");
      break;
    }
    const next = location ? new URL(location, url) : undefined;
    // After credentials are sent, the redirect chain must stay on CIAM.
    if (next?.origin !== CIAM_BASE_URL) throw credentialsRefusal(res, next, loginPage);
    url = next.toString();
  }
  if (!code) throw new CookidooError("credentials", 0, "Login redirected too often");

  const answer = await postForm(oidc.token, { grant_type: "authorization_code", code, redirect_uri: OAUTH_REDIRECT_URI, code_verifier: verifier }, "token", "The token exchange", timeLeft());
  if (!answer.ok) throw new CookidooError("token", answer.status, "Token exchange failed");
  const json = answer.json();
  return { ...readTokens(json, "token"), ...readIdentity(json) };
}

function redirectTarget(res: Response, base: string, stage: LoginStage): string | undefined {
  const location = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
  // The error of new URL() would carry the address, which can hold the email.
  if (location && !URL.canParse(location, base)) throw new CookidooError(stage, res.status, "Login flow redirected to an unreadable address");
  return location ?? undefined;
}

// Why the credentials led nowhere. Cookidoo answers a wrong email or password with a redirect
// back to its login page and ?error=invalid_username_password. Another code, an error status or
// a redirect elsewhere (a bot check, a further step) is a login that failed for another reason.
// The login page again without any code cannot be told apart and counts as wrong credentials.
// The redirect address holds the email, so it never goes into the message.
function credentialsRefusal(res: Response, next: URL | undefined, loginPage: URL): CookidooError {
  const { status } = res;
  if (!next) {
    return res.ok && !res.headers.has("cf-mitigated") ? new InvalidCredentialsError(status) : new CookidooError("credentials", status, "The login was blocked or failed");
  }
  if (next.origin !== loginPage.origin) return new CookidooError("credentials", status, `Login flow redirected to an unexpected host: ${next.origin}`);
  const error = next.searchParams.get("error");
  if (error ? /^invalid_(username|user|password|credentials)/.test(error) : next.pathname === loginPage.pathname) return new InvalidCredentialsError(status);
  return new CookidooError("credentials", status, `The login was not completed (${error ? (safeCode(error) ?? "unknown error") : "Cookidoo asks for a further step"})`);
}

// Account id and email from the token response.
//
// The ID token's signature is not checked. It comes straight from the token endpoint over TLS, in
// answer to our own code and PKCE verifier, and OpenID Connect Core 3.1.3.7 (6) accepts that in
// place of the signature: whoever could forge it here could also forge the keys to check it with.
// Issuer, audience and end are still compared, as that section requires. An ID token must never
// reach this function from a browser or an AI client.
function readIdentity(json: Record<string, unknown>): Pick<CookidooLogin, "accountId" | "email"> {
  const fail = (message: string) => new CookidooError("token", 200, message);
  let claims: JWTPayload = {};
  if (json.id_token !== undefined) {
    try {
      claims = decodeJwt(String(json.id_token));
    } catch {
      throw fail("The ID token could not be read");
    }
    if (claims.iss !== CIAM_BASE_URL) throw fail("The ID token has another issuer");
    if (![claims.aud].flat().includes(OAUTH_CLIENT_ID)) throw fail("The ID token is for another client");
    if (typeof claims.exp !== "number" || claims.exp * 1000 < Date.now() - ID_TOKEN_CLOCK_SKEW_MS) throw fail("The ID token has expired");
    if (json.sub !== undefined && json.sub !== claims.sub) throw fail("The token response names two accounts");
  }
  const accountId = claims.sub ?? json.sub;
  if (typeof accountId !== "string" || !accountId) throw fail("The token response has no account id");
  return { accountId, email: typeof claims.email === "string" && claims.email ? claims.email : undefined };
}

// The authorize endpoint redirects to the regional login page (e.g.
// https://eu.login.vorwerk.com/ciam/login), whose form posts back to CIAM.
function assertLoginPageOrigin(url: string): void {
  const { protocol, host, origin } = new URL(url);
  if (protocol === "https:" && (origin === CIAM_BASE_URL || host.endsWith(".login.vorwerk.com"))) return;
  throw new CookidooError("login-page", 0, `Login flow redirected to an unexpected host: ${origin}`);
}
