// GET /authorize: checks the client and PKCE, then sends the user to the login page.

import type { Hono } from "hono";
import type { AppDeps, AppEnv } from "../deps.js";
import { startLogin } from "../login/request.js";
import { isLoopback, page, readClient, redirectMatches, redirectToClient } from "./shared.js";

// The name the settings page shows for the connection. Clients choose it freely, so control
// characters (which Postgres partly refuses) go, and a client without a name gets one.
function appName(clientName: unknown, redirectUri: string): string {
  const name = typeof clientName === "string" ? clientName.replace(/\p{C}/gu, "").trim() : "";
  const url = new URL(redirectUri);
  return name || (isLoopback(url) ? "Local app" : url.host);
}

// GET /authorize.
export function mountAuthorize(app: Hono<AppEnv>, { config }: AppDeps): void {
  app.get("/authorize", async (c) => {
    c.header("Cache-Control", "no-store");
    const q = c.req.query();
    const client = q.client_id
      ? await readClient(config, q.client_id)
      : undefined;
    const registered = Array.isArray(client?.redirect_uris)
      ? (client.redirect_uris as string[])
      : [];
    const redirectUri = q.redirect_uri;
    // Without a valid client and redirect URI there is nowhere safe to redirect errors to.
    if (
      !client ||
      !q.client_id ||
      !redirectUri ||
      !redirectMatches(registered, redirectUri)
    ) {
      return page(c, 400, "Invalid request", "Unknown client or redirect URI.");
    }
    const refuse = (error: string, error_description?: string) =>
      c.redirect(redirectToClient(config, redirectUri, { error, error_description, state: q.state }));
    if (q.response_type !== "code") return refuse("unsupported_response_type");
    if (!q.code_challenge || q.code_challenge_method !== "S256") return refuse("invalid_request", "PKCE S256 required");
    if (
      q.resource &&
      q.resource !== config.resource &&
      q.resource !== config.baseUrl
    ) {
      return refuse("invalid_target");
    }

    const loginPage = await startLogin(c, config, {
      purpose: "connect",
      client_id: q.client_id,
      client_name: appName(client.client_name, redirectUri),
      redirect_uri: redirectUri,
      code_challenge: q.code_challenge,
      state: q.state,
    });
    return loginPage ? c.redirect(loginPage) : refuse("invalid_request", "The request is too long");
  });
}
