// Where CookidooClient gets its access token from.

import type { CookidooConfig } from "../config/env.js";
import { EXPIRY_MARGIN_MS } from "../constants/cookidoo.js";
import { discoverEndpoints, refreshTokens, type OidcEndpoints, type Tokens } from "./auth.js";
import { CookidooError } from "./errors.js";
import { loginToCookidoo } from "./login.js";

export interface AccessTokenSource {
  // A valid access token, refreshed first when needed. `rejected` is a token Cookidoo just
  // answered with 401: the source must return a different one or throw.
  accessToken(rejected?: string): Promise<string>;
}

// The one account from the environment variables, until every connection has its own tokens.
// Tokens are cached while the instance is warm.
export class EnvSession implements AccessTokenSource {
  private tokens: Tokens | undefined;
  private oidc: OidcEndpoints | undefined;
  private inflight: Promise<Tokens> | undefined;

  constructor(private readonly cfg: CookidooConfig) {}

  async accessToken(rejected?: string): Promise<string> {
    const { tokens } = this;
    if (tokens && tokens.accessToken !== rejected && Date.now() < tokens.expiresAt - EXPIRY_MARGIN_MS) return tokens.accessToken;
    // One refresh or login at a time per instance: the refresh token rotates,
    // so a second concurrent refresh could be rejected.
    this.inflight ??= this.renew().finally(() => {
      this.inflight = undefined;
    });
    return (await this.inflight).accessToken;
  }

  private async renew(): Promise<Tokens> {
    this.oidc ??= await discoverEndpoints();
    if (this.tokens) {
      try {
        return (this.tokens = await refreshTokens(this.oidc, this.tokens.refreshToken));
      } catch (e) {
        // A refused refresh token means signing in again. A timeout or a Cookidoo outage (5xx)
        // does not: keep the tokens and fail this call, so the password is not sent for nothing.
        if (!(e instanceof CookidooError) || e.status === 0 || e.status >= 500) throw e;
        this.tokens = undefined;
      }
    }
    const { email, password, country, locale } = this.cfg;
    return (this.tokens = await loginToCookidoo(this.oidc, { email, password, site: { country, locale } }));
  }
}
