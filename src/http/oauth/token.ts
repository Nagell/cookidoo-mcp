// POST /token: authorization code and refresh token exchange (PKCE S256; a code works once, refresh tokens stay valid until they expire).

import type { Hono } from "hono";
import type { AccountStore } from "../../accounts/store.js";
import { readAccess, type ConnectionAccess } from "../../auth/access.js";
import { unseal, type Claims } from "../../auth/tokens.js";
import type { AppDeps, AppEnv } from "../deps.js";
import { issueTokens, nowSeconds, oauthError, pkceS256, safeEqual } from "./shared.js";

// POST /token.
export function mountToken(app: Hono<AppEnv>, { config, accounts }: AppDeps): void {
  // The access of a code or refresh token while its connection exists. A database that does not
  // answer throws here and becomes a 503 (app.ts), never invalid_grant: the client would drop a
  // working connection.
  const activeAccess = async (store: AccountStore, claims: Claims): Promise<ConnectionAccess | undefined> => {
    const access = readAccess(claims);
    return access && (await store.getConnection(access.user, access.connection)) ? access : undefined;
  };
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
      const store = accounts();
      const access = await activeAccess(store, claims);
      if (!access)
        return oauthError(c, "invalid_grant", "The connection was removed");
      // Last, so that only the client that started the sign-in can use the code up.
      if (!claims.jti || !claims.exp || !(await store.useTicket(`code:${claims.jti}`, new Date(claims.exp * 1000))))
        return oauthError(c, "invalid_grant", "Code was already used");
      return c.json(await issueTokens(config, access, clientId));
    }

    // Refresh tokens are stateless and not single-use: each refresh issues a new pair, the old
    // token stays valid until it expires or its connection is removed. Rotating AUTH_SECRET
    // ends all of them.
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
      const sessionEnd = claims.session_end;
      if (typeof sessionEnd !== "number" || sessionEnd <= nowSeconds())
        return oauthError(c, "invalid_grant", "Session expired, sign in again");
      const access = await activeAccess(accounts(), claims);
      if (!access)
        return oauthError(c, "invalid_grant", "The connection was removed");
      return c.json(
        await issueTokens(config, access, String(claims.client_id), sessionEnd),
      );
    }

    return oauthError(
      c,
      "unsupported_grant_type",
      "Only authorization_code and refresh_token are supported",
    );
  });
}
