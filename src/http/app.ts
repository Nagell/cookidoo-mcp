import { Hono } from "hono";
import { ConnectionSession } from "../accounts/connection-session.js";
import { DatabaseUnavailableError } from "../accounts/database.js";
import { createAccountLink } from "../auth/tickets.js";
import { CookidooClient } from "../cookidoo/client.js";
import { findSite } from "../cookidoo/sites.js";
import { labelsFor } from "../i18n/index.js";
import { handleMcp } from "../mcp/server.js";
import { mountAccount } from "./account/routes.js";
import { mountCleanup } from "./cleanup.js";
import type { AppDeps, AppEnv } from "./deps.js";
import { mountLanding, redirectBrowsers } from "./landing.js";
import { mountLogin } from "./login/session.js";
import { createRateLimiter, requestLog, requireConnection } from "./middleware.js";
import { mountAuthorize } from "./oauth/authorize.js";
import { mountMetadata } from "./oauth/metadata.js";
import { mountRegister } from "./oauth/register.js";
import { mountToken } from "./oauth/token.js";

// The whole HTTP app: request log, the info page, OAuth routes, the addresses behind the login
// and settings pages, the daily job, and /mcp behind the connection check and rate limit.
export function createApp(deps: AppDeps): Hono<AppEnv> {
  const { config, endpoints } = deps;
  const app = new Hono<AppEnv>();
  const limit = createRateLimiter();

  app.use(requestLog);

  mountLanding(app, deps);
  mountMetadata(app, deps);
  mountRegister(app, deps);
  mountAuthorize(app, deps);
  mountToken(app, deps);
  mountLogin(app, deps);
  mountAccount(app, deps);
  mountCleanup(app, deps);
  app.use("/mcp", redirectBrowsers);
  app.use("/mcp", requireConnection(deps));
  app.all("/mcp", (c) => {
    const { accounts: store, access, connection, startedAt } = c.var;
    const site = findSite(connection.site);
    if (!site) throw new Error("The saved site is not in the list");
    const accountLink = () => createAccountLink(config, access);
    // One client per request and connection: nothing of a user stays in the instance.
    const session = new ConnectionSession({ store, newStore: deps.accounts, access, connection, endpoints, accountLink, startedAt });
    return handleMcp(c.req.raw, {
      store: new CookidooClient(site, session),
      labels: labelsFor(site.locale),
      checkRate: () => limit(access.user),
      accountLink,
    });
  });
  app.notFound((c) => c.text("Not found", 404));
  app.onError((err, c) => {
    console.error(JSON.stringify({ path: c.req.path, error: err.name }));
    c.header("Cache-Control", "no-store");
    if (err instanceof DatabaseUnavailableError) {
      // An outage must not look like a sign-out (design D5). AI clients read the OAuth code,
      // the two pages the one from their contracts.
      const forClient = c.req.path === "/mcp" || c.req.path === "/token";
      return c.json({ error: forClient ? "temporarily_unavailable" : "unavailable" }, 503);
    }
    return c.json({ error: "server_error" }, 500);
  });
  return app;
}
