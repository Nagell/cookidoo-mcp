import { Hono } from "hono";
import type { Labels } from "../i18n/index.js";
import { handleMcp } from "../mcp/server.js";
import { mountOAuth, requireBearer, type AuthVariables, type OAuthDeps } from "./oauth/shared.js";
import type { RecipeStore } from "../cookidoo/client.js";
import { createRateLimiter } from "./middleware.js";

export type AppEnv = { Variables: AuthVariables };

export interface AppDeps extends OAuthDeps {
  store: RecipeStore;
  // Label language from COOKIDOO_LOCALE; default German.
  labels?: Labels;
}

export function createApp(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const limit = createRateLimiter();

  // Log method, path (never the query string: it carries codes and state)
  // and status. No headers, no bodies.
  app.use(async (c, next) => {
    const started = Date.now();
    await next();
    console.log(JSON.stringify({ method: c.req.method, path: c.req.path, status: c.res.status, ms: Date.now() - started }));
  });

  mountOAuth(app, deps);
  app.use("/mcp", requireBearer<AppEnv>(deps.config));
  app.all("/mcp", (c) => {
    const user = c.get("user");
    return handleMcp(c.req.raw, { store: deps.store, labels: deps.labels, checkRate: () => limit(user) });
  });
  app.notFound((c) => c.text("Not found", 404));
  app.onError((err, c) => {
    console.error(JSON.stringify({ path: c.req.path, error: err.name }));
    return c.json({ error: "server_error" }, 500);
  });
  return app;
}
