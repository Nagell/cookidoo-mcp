// Stateless OAuth 2.1 authorization server for Claude custom connectors:
// metadata, dynamic client registration, authorize (via Google sign-in),
// token exchange with PKCE S256, and the bearer check for /mcp.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Context, Hono, MiddlewareHandler } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { isAllowedEmail, type AuthConfig } from "../../config/env.js";
import { seal, sign, unseal, verify, type Claims } from "../../auth/tokens.js";
import type { GoogleAuth } from "../../auth/google.js";

const CODE_TTL = 60;
const PENDING_TTL = 600;
const ACCESS_TTL = 3600;
const REFRESH_TTL = 30 * 24 * 3600;
const nowSeconds = () => Math.floor(Date.now() / 1000);

// Absolute end of a sign-in: refreshing never extends a session past this.
const SESSION_MAX = 90 * 24 * 3600;
const NONCE_COOKIE = "oauth_nonce";
const CLAUDE_CALLBACKS = new Set([
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
]);

export interface OAuthDeps {
  config: AuthConfig;
  google: GoogleAuth;
}

export interface AuthVariables {
  user: string;
}

function parseUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

function isLoopback(url: URL): boolean {
  return (
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  );
}

export function isAllowedRedirectUri(uri: string): boolean {
  if (CLAUDE_CALLBACKS.has(uri)) return true;
  const url = parseUrl(uri);
  return url !== undefined && isLoopback(url) && url.hash === "";
}

// Registered URIs match exactly; loopback URIs match with any port (RFC 8252 §7.3).
function redirectMatches(registered: string[], uri: string): boolean {
  if (registered.includes(uri)) return true;
  const url = parseUrl(uri);
  if (!url || !isLoopback(url)) return false;
  return registered.some((r) => {
    const reg = parseUrl(r);
    return (
      reg !== undefined &&
      isLoopback(reg) &&
      reg.hostname === url.hostname &&
      reg.pathname === url.pathname &&
      reg.search === url.search
    );
  });
}

function pkceS256(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function page(
  c: Context,
  status: 400 | 403,
  title: string,
  text: string,
): Response {
  return c.html(
    `<!doctype html><meta charset="utf-8"><title>${title}</title><h1>${title}</h1><p>${text}</p>`,
    status,
  );
}

function oauthError(
  c: Context,
  error: string,
  description: string,
  status: 400 | 401 = 400,
): Response {
  c.header("Cache-Control", "no-store");
  return c.json({ error, error_description: description }, status);
}

function redirectWith(
  uri: string,
  params: Record<string, string | undefined>,
): string {
  const url = new URL(uri);
  for (const [k, v] of Object.entries(params))
    if (v !== undefined) url.searchParams.set(k, v);
  return url.toString();
}

async function readClient(
  deps: OAuthDeps,
  clientId: string,
): Promise<Claims | undefined> {
  try {
    return await verify(deps.config.keys, "cid", clientId);
  } catch {
    return undefined;
  }
}

// sessionEnd: unix seconds after which this sign-in's refresh tokens stop working.
async function issueTokens(deps: OAuthDeps, email: string, clientId: string, sessionEnd = nowSeconds() + SESSION_MAX) {
  const { config } = deps;
  const accessToken = await sign(
    config.keys,
    "at",
    { sub: email, client_id: clientId },
    {
      ttlSeconds: ACCESS_TTL,
      audience: config.resource,
      issuer: config.baseUrl,
    },
  );
  const refreshToken = await seal(
    config.keys,
    "rt",
    { sub: email, client_id: clientId, session_end: sessionEnd },
    { ttlSeconds: Math.max(1, Math.min(REFRESH_TTL, sessionEnd - nowSeconds())) },
  );
  return {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: ACCESS_TTL,
    refresh_token: refreshToken,
  };
}

export function mountOAuth<E extends { Variables: AuthVariables }>(
  app: Hono<E>,
  deps: OAuthDeps,
): void {
  const { config } = deps;
  const googleRedirect = `${config.baseUrl}/google/callback`;

  const protectedResource = (c: Context) =>
    c.json({
      resource: config.resource,
      authorization_servers: [config.baseUrl],
      bearer_methods_supported: ["header"],
    });
  app.get("/.well-known/oauth-protected-resource", protectedResource);
  app.get("/.well-known/oauth-protected-resource/mcp", protectedResource);

  app.get("/.well-known/oauth-authorization-server", (c) =>
    c.json({
      issuer: config.baseUrl,
      authorization_endpoint: `${config.baseUrl}/authorize`,
      token_endpoint: `${config.baseUrl}/token`,
      registration_endpoint: `${config.baseUrl}/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
    }),
  );

  // Stateless DCR: the client_id is a signed record of the redirect URIs.
  app.post("/register", async (c) => {
    const body = (await c.req.json().catch(() => undefined)) as
      { redirect_uris?: unknown; client_name?: unknown } | undefined;
    const uris = body?.redirect_uris;
    if (
      !Array.isArray(uris) ||
      uris.length === 0 ||
      !uris.every((u): u is string => typeof u === "string")
    ) {
      return oauthError(
        c,
        "invalid_redirect_uri",
        "redirect_uris must be a non-empty list of strings",
      );
    }
    if (!uris.every(isAllowedRedirectUri)) {
      return oauthError(
        c,
        "invalid_redirect_uri",
        "Only Claude callback and loopback redirect URIs are allowed",
      );
    }
    const clientName =
      typeof body?.client_name === "string"
        ? body.client_name.slice(0, 100)
        : undefined;
    const clientId = await sign(config.keys, "cid", {
      redirect_uris: uris,
      client_name: clientName,
    });
    return c.json(
      {
        client_id: clientId,
        client_id_issued_at: Math.floor(Date.now() / 1000),
        client_name: clientName,
        redirect_uris: uris,
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
      },
      201,
    );
  });

  app.get("/authorize", async (c) => {
    const q = c.req.query();
    const client = q.client_id
      ? await readClient(deps, q.client_id)
      : undefined;
    const registered = Array.isArray(client?.redirect_uris)
      ? (client.redirect_uris as string[])
      : [];
    // Without a valid client and redirect URI there is nowhere safe to redirect errors to.
    if (
      !client ||
      !q.redirect_uri ||
      !redirectMatches(registered, q.redirect_uri)
    ) {
      return page(c, 400, "Invalid request", "Unknown client or redirect URI.");
    }
    if (q.response_type !== "code") {
      return c.redirect(
        redirectWith(q.redirect_uri, {
          error: "unsupported_response_type",
          state: q.state,
        }),
      );
    }
    if (!q.code_challenge || q.code_challenge_method !== "S256") {
      return c.redirect(
        redirectWith(q.redirect_uri, {
          error: "invalid_request",
          error_description: "PKCE S256 required",
          state: q.state,
        }),
      );
    }
    if (
      q.resource &&
      q.resource !== config.resource &&
      q.resource !== config.baseUrl
    ) {
      return c.redirect(
        redirectWith(q.redirect_uri, {
          error: "invalid_target",
          state: q.state,
        }),
      );
    }

    // The pending request travels in Google's state parameter; a cookie
    // binds it to this browser.
    const nonce = randomBytes(16).toString("base64url");
    const pending = await seal(
      config.keys,
      "par",
      {
        client_id: q.client_id,
        redirect_uri: q.redirect_uri,
        code_challenge: q.code_challenge,
        state: q.state,
        nonce,
      },
      { ttlSeconds: PENDING_TTL },
    );
    setCookie(c, NONCE_COOKIE, nonce, {
      httpOnly: true,
      secure: config.baseUrl.startsWith("https://"),
      sameSite: "Lax",
      path: "/google/callback",
      maxAge: PENDING_TTL,
    });
    return c.redirect(
      deps.google.authorizeUrl({
        state: pending,
        nonce,
        redirectUri: googleRedirect,
      }),
    );
  });

  app.get("/google/callback", async (c) => {
    const { code, state } = c.req.query();
    if (!code || !state)
      return page(
        c,
        400,
        "Sign-in failed",
        "Google did not complete the sign-in.",
      );
    let pending: Claims;
    try {
      pending = await unseal(config.keys, "par", state);
    } catch {
      return page(
        c,
        400,
        "Sign-in failed",
        "The sign-in request expired. Start again from Claude.",
      );
    }
    const nonce = getCookie(c, NONCE_COOKIE);
    if (
      !nonce ||
      typeof pending.nonce !== "string" ||
      !safeEqual(nonce, pending.nonce)
    ) {
      return page(
        c,
        400,
        "Sign-in failed",
        "The sign-in was started in a different browser.",
      );
    }

    let identity;
    try {
      identity = await deps.google.exchange({
        code,
        redirectUri: googleRedirect,
        nonce: pending.nonce,
      });
    } catch {
      return page(
        c,
        400,
        "Sign-in failed",
        "Google sign-in could not be verified.",
      );
    }
    if (!identity.emailVerified || !isAllowedEmail(config, identity.email)) {
      return page(
        c,
        403,
        "Not authorised",
        "This Google account is not allowed to use this server.",
      );
    }

    const authCode = await seal(
      config.keys,
      "code",
      {
        client_id: pending.client_id,
        redirect_uri: pending.redirect_uri,
        code_challenge: pending.code_challenge,
        email: identity.email.toLowerCase(),
      },
      { ttlSeconds: CODE_TTL },
    );
    return c.redirect(
      redirectWith(String(pending.redirect_uri), {
        code: authCode,
        state: typeof pending.state === "string" ? pending.state : undefined,
      }),
    );
  });

  app.post("/token", async (c) => {
    const body = await c.req.parseBody();
    const field = (name: string) =>
      typeof body[name] === "string" ? (body[name] as string) : undefined;
    const grantType = field("grant_type");
    c.header("Cache-Control", "no-store");

    if (grantType === "authorization_code") {
      const code = field("code");
      const verifier = field("code_verifier");
      const clientId = field("client_id");
      const redirectUri = field("redirect_uri");
      if (!code || !verifier || !clientId || !redirectUri)
        return oauthError(
          c,
          "invalid_request",
          "code, code_verifier, client_id and redirect_uri are required",
        );
      let claims: Claims;
      try {
        claims = await unseal(config.keys, "code", code);
      } catch {
        return oauthError(
          c,
          "invalid_grant",
          "Invalid or expired authorization code",
        );
      }
      if (claims.client_id !== clientId || claims.redirect_uri !== redirectUri)
        return oauthError(
          c,
          "invalid_grant",
          "Code was issued to another client or redirect URI",
        );
      if (
        typeof claims.code_challenge !== "string" ||
        !safeEqual(pkceS256(verifier), claims.code_challenge)
      )
        return oauthError(c, "invalid_grant", "PKCE verification failed");
      if (!isAllowedEmail(config, claims.email))
        return oauthError(c, "invalid_grant", "User is no longer allowed");
      return c.json(await issueTokens(deps, claims.email, clientId));
    }

    if (grantType === "refresh_token") {
      const refreshToken = field("refresh_token");
      if (!refreshToken)
        return oauthError(c, "invalid_request", "refresh_token is required");
      let claims: Claims;
      try {
        claims = await unseal(config.keys, "rt", refreshToken);
      } catch {
        return oauthError(
          c,
          "invalid_grant",
          "Invalid or expired refresh token",
        );
      }
      const clientId = field("client_id");
      if (clientId && clientId !== claims.client_id)
        return oauthError(
          c,
          "invalid_grant",
          "Refresh token was issued to another client",
        );
      if (!isAllowedEmail(config, claims.sub))
        return oauthError(c, "invalid_grant", "User is no longer allowed");
      // Tokens from before session_end existed start their 90 days now.
      const sessionEnd = typeof claims.session_end === "number" ? claims.session_end : nowSeconds() + SESSION_MAX;
      if (sessionEnd <= nowSeconds())
        return oauthError(c, "invalid_grant", "Session expired, sign in again");
      return c.json(
        await issueTokens(deps, claims.sub, String(claims.client_id), sessionEnd),
      );
    }

    return oauthError(
      c,
      "unsupported_grant_type",
      "Only authorization_code and refresh_token are supported",
    );
  });
}

export function requireBearer<E extends { Variables: AuthVariables }>(
  config: AuthConfig,
): MiddlewareHandler<E> {
  const challenge = `Bearer resource_metadata="${config.baseUrl}/.well-known/oauth-protected-resource"`;
  return async (c, next) => {
    const header = c.req.header("Authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    let email: unknown;
    if (token) {
      try {
        email = (
          await verify(config.keys, "at", token, {
            audience: config.resource,
            issuer: config.baseUrl,
          })
        ).sub;
      } catch {
        email = undefined;
      }
    }
    if (!isAllowedEmail(config, email)) {
      c.header(
        "WWW-Authenticate",
        token ? `${challenge}, error="invalid_token"` : challenge,
      );
      return c.json({ error: "invalid_token" }, 401);
    }
    c.set("user", email);
    await next();
  };
}
