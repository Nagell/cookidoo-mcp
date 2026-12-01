// Cookidoo login as the Android app does it (CIAM, PKCE), token refresh, and one
// renewal at a time. Login flow follows miaucl/cookidoo-api (MIT, https://github.com/miaucl/cookidoo-api).

import { createHash, randomBytes } from "node:crypto";
import type { CookidooConfig } from "../config/env.js";
import {
  CIAM_BASE_URL,
  CIAM_LOGIN_SRV_URL,
  EXPIRY_MARGIN_MS,
  LOGIN_TIMEOUT_MS,
  LOGIN_USER_AGENT,
  MAX_REDIRECTS,
  OAUTH_CLIENT_ID,
  OAUTH_REDIRECT_URI,
  OAUTH_SCOPE,
  OIDC_DISCOVERY_URL,
} from "../constants/cookidoo.js";
import { CookidooError, timed, type LoginStage } from "./errors.js";
import { snippet } from "./normalize.js";

interface Tokens {
  accessToken: string;
  refreshToken: string | undefined;
  expiresAt: number;
}

interface OidcConfig {
  authorization_endpoint: string;
  token_endpoint: string;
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

function base64url(buf: Buffer): string {
  return buf.toString("base64url");
}

// The CIAM login form carries a requestId the credentials POST must send back.
export function extractRequestId(html: string): string | undefined {
  const match =
    /<input[^>]*name=["']requestId["'][^>]*value=["']([^"']+)["']/i.exec(html) ??
    /<input[^>]*value=["']([0-9a-f-]{36})["'][^>]*name=["']requestId["']/i.exec(html);
  return match?.[1];
}

// One Cookidoo login per instance: tokens are cached while the instance is warm.
export class CiamSession {
  private tokens: Tokens | undefined;
  private oidc: OidcConfig | undefined;
  private inflight: Promise<void> | undefined;

  constructor(private readonly cfg: CookidooConfig) {}

  // A valid access token, logging in or refreshing first when needed.
  async accessToken(): Promise<string> {
    if (!this.tokens || Date.now() >= this.tokens.expiresAt - EXPIRY_MARGIN_MS) await this.renew();
    return this.tokens?.accessToken ?? "";
  }

  // One refresh or login at a time per instance: the refresh token rotates,
  // so a second concurrent refresh could be rejected.
  renew(): Promise<void> {
    this.inflight ??= this.refreshOrLogin().finally(() => {
      this.inflight = undefined;
    });
    return this.inflight;
  }

  private async refreshOrLogin(): Promise<void> {
    if (this.tokens?.refreshToken) {
      try {
        await this.refresh(this.tokens.refreshToken);
        return;
      } catch {
        this.tokens = undefined;
      }
    }
    await this.login();
  }

  private async discovery(): Promise<OidcConfig> {
    if (this.oidc) return this.oidc;
    const res = await timed((signal) => fetch(OIDC_DISCOVERY_URL, { headers: { "User-Agent": LOGIN_USER_AGENT }, signal }), LOGIN_TIMEOUT_MS, "discovery", "OIDC discovery");
    if (!res.ok) throw new CookidooError("discovery", res.status, "OIDC discovery failed", snippet(await res.text()));
    const json = (await res.json()) as Partial<OidcConfig>;
    if (!json.authorization_endpoint || !json.token_endpoint) {
      throw new CookidooError("discovery", res.status, "OIDC discovery document is missing endpoints");
    }
    this.oidc = { authorization_endpoint: json.authorization_endpoint, token_endpoint: json.token_endpoint };
    return this.oidc;
  }

  private async login(): Promise<void> {
    const oidc = await this.discovery();
    // fetch keeps no cookies across redirects, so the login follows each hop by hand
    // (redirect: "manual") and carries the CIAM session cookies per host in this jar.
    // Every hop is pinned to the expected hosts (assertLoginPageOrigin, assertCiamOrigin).
    const jar = new CookieJar();
    const verifier = base64url(randomBytes(48));
    const challenge = base64url(createHash("sha256").update(verifier).digest());
    const state = base64url(randomBytes(12));

    const authorize = new URL(oidc.authorization_endpoint);
    authorize.search = new URLSearchParams({
      response_type: "code",
      client_id: OAUTH_CLIENT_ID,
      redirect_uri: OAUTH_REDIRECT_URI,
      market: this.cfg.country,
      scope: OAUTH_SCOPE,
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      ui_locales: this.cfg.locale,
    }).toString();

    // Reach the CIAM login form, following redirects and keeping cookies.
    let url = authorize.toString();
    let page: Response | undefined;
    for (let i = 0; i < MAX_REDIRECTS; i++) {
      const res = await timed(
        (signal) => fetch(url, { redirect: "manual", headers: { "User-Agent": LOGIN_USER_AGENT, Cookie: jar.header(url) }, signal }),
        LOGIN_TIMEOUT_MS,
        "login-page",
        "The CIAM login page",
      );
      jar.store(url, res);
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        url = new URL(location, url).toString();
        assertLoginPageOrigin(url);
        continue;
      }
      page = res;
      break;
    }
    if (!page || page.status !== 200) {
      throw new CookidooError("login-page", page?.status ?? 0, "Could not reach the CIAM login page", page ? snippet(await page.text()) : undefined);
    }
    const requestId = extractRequestId(await page.text());
    if (!requestId) throw new CookidooError("login-page", 200, "Could not find requestId on the login page");

    // Submit credentials and follow the redirect chain until the app redirect URI.
    url = CIAM_LOGIN_SRV_URL;
    let method = "POST";
    let body: string | undefined = new URLSearchParams({
      requestId,
      username: this.cfg.email,
      password: this.cfg.password,
    }).toString();
    let code: string | undefined;
    let lastStatus = 0;
    for (let i = 0; i < MAX_REDIRECTS; i++) {
      const headers: Record<string, string> = { "User-Agent": LOGIN_USER_AGENT, Cookie: jar.header(url) };
      if (body) headers["Content-Type"] = "application/x-www-form-urlencoded";
      const res = await timed((signal) => fetch(url, { method, headers, body, redirect: "manual", signal }), LOGIN_TIMEOUT_MS, "credentials", "The CIAM login");
      jar.store(url, res);
      lastStatus = res.status;
      const location = res.headers.get("location");
      if (!(res.status >= 300 && res.status < 400 && location)) break;
      if (location.startsWith(OAUTH_REDIRECT_URI)) {
        const query = new URL(location).searchParams;
        if (query.get("state") !== state) throw new CookidooError("credentials", res.status, "OAuth state mismatch");
        code = query.get("code") ?? undefined;
        break;
      }
      url = new URL(location, url).toString();
      assertCiamOrigin(url, "credentials");
      method = "GET";
      body = undefined;
    }
    if (!code) {
      throw new CookidooError("credentials", lastStatus, "Login rejected: no authorization code (check email and password, or the login was blocked)");
    }

    const res = await timed((signal) => fetch(oidc.token_endpoint, {
      signal,
      method: "POST",
      headers: { "User-Agent": LOGIN_USER_AGENT, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: OAUTH_REDIRECT_URI,
        code_verifier: verifier,
        client_id: OAUTH_CLIENT_ID,
      }).toString(),
    }), LOGIN_TIMEOUT_MS, "token", "The token exchange");
    if (!res.ok) throw new CookidooError("token", res.status, "Token exchange failed", snippet(await res.text()));
    this.applyTokens((await res.json()) as Record<string, unknown>, "token");
  }

  private async refresh(refreshToken: string): Promise<void> {
    const oidc = await this.discovery();
    const res = await timed((signal) => fetch(oidc.token_endpoint, {
      signal,
      method: "POST",
      headers: { "User-Agent": LOGIN_USER_AGENT, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: OAUTH_CLIENT_ID,
      }).toString(),
    }), LOGIN_TIMEOUT_MS, "refresh", "The token refresh");
    if (!res.ok) throw new CookidooError("refresh", res.status, "Token refresh failed");
    this.applyTokens((await res.json()) as Record<string, unknown>, "refresh");
  }

  private applyTokens(payload: Record<string, unknown>, stage: LoginStage): void {
    const accessToken = payload.access_token;
    if (typeof accessToken !== "string") throw new CookidooError(stage, 200, "Unexpected token response");
    // A refresh response may omit the refresh token: keep the previous one.
    // Without expires_in, assume 12 hours (43200 s).
    const refreshToken = typeof payload.refresh_token === "string" ? payload.refresh_token : this.tokens?.refreshToken;
    const expiresIn = typeof payload.expires_in === "number" ? payload.expires_in : 43200;
    this.tokens = { accessToken, refreshToken, expiresAt: Date.now() + expiresIn * 1000 };
  }
}

// The authorize endpoint redirects to the regional login page (e.g.
// https://eu.login.vorwerk.com/ciam/login), whose form posts back to CIAM.
function assertLoginPageOrigin(url: string): void {
  const { protocol, host, origin } = new URL(url);
  if (protocol === "https:" && (origin === CIAM_BASE_URL || host.endsWith(".login.vorwerk.com"))) return;
  throw new CookidooError("login-page", 0, `Login flow redirected to an unexpected host: ${origin}`);
}

// After credentials are sent, the redirect chain must stay on CIAM.
function assertCiamOrigin(url: string, stage: LoginStage): void {
  if (new URL(url).origin !== CIAM_BASE_URL) {
    throw new CookidooError(stage, 0, `Login flow redirected off the CIAM host: ${new URL(url).origin}`);
  }
}
