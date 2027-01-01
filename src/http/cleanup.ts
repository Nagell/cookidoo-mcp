// GET /cron/cleanup: the daily job from vercel.json that deletes expired data.

import type { Hono } from "hono";
import type { AppDeps, AppEnv } from "./deps.js";
import { safeEqual } from "./oauth/shared.js";
import { noStore } from "./pages.js";

export function mountCleanup(app: Hono<AppEnv>, { config, accounts }: AppDeps): void {
  app.get("/cron/cleanup", noStore, async (c) => {
    if (!safeEqual(c.req.header("Authorization") ?? "", `Bearer ${config.cronSecret}`)) return c.json({ error: "unauthorized" }, 401);
    const deleted = await accounts().cleanUp();
    console.log(JSON.stringify({ cleanup: deleted }));
    return c.json({ deleted });
  });
}
