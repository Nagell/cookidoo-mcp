import { Hono } from "hono";
import type { Labels } from "../i18n/index.js";
import { handleMcp } from "../mcp/server.js";
import { mountAuthorize } from "./oauth/authorize.js";
import { mountGoogleCallback } from "./oauth/callback.js";
import { mountMetadata } from "./oauth/metadata.js";
import { mountRegister } from "./oauth/register.js";
import type { AuthVariables, OAuthDeps } from "./oauth/shared.js";
import { mountToken } from "./oauth/token.js";
import type { RecipeStore } from "../cookidoo/client.js";
import { createRateLimiter, requestLog, requireBearer } from "./middleware.js";

export interface AppEnv {
  Variables: AuthVariables;
}

export interface AppDeps extends OAuthDeps {
  store: RecipeStore;
  // Label language from COOKIDOO_LOCALE; default German.
  labels?: Labels;
}

export function createApp(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const limit = createRateLimiter();

  app.use(requestLog);

  mountMetadata(app, deps);
  mountRegister(app, deps);
  mountAuthorize(app, deps);
  mountGoogleCallback(app, deps);
  mountToken(app, deps);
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
