// Vercel entry point: every route is rewritten here (see vercel.json).

import { handle } from "hono/vercel";
import { createApp } from "../src/app.js";
import { loadAuthConfig } from "../src/config/env.js";
import { CookidooClient } from "../src/cookidoo.js";
import { createGoogleAuth } from "../src/google.js";
import { labelsFor } from "../src/labels.js";

const config = loadAuthConfig();
// Module-level: the Cookidoo token stays cached while the instance is warm.
const locale = process.env.COOKIDOO_LOCALE ?? "de-DE";
const store = new CookidooClient({
  email: process.env.COOKIDOO_EMAIL ?? "",
  password: process.env.COOKIDOO_PASSWORD ?? "",
  country: process.env.COOKIDOO_COUNTRY ?? "de",
  locale,
});
const app = createApp({ config, google: createGoogleAuth(config), store, labels: labelsFor(locale) });
const handler = handle(app);

export const GET = handler;
export const POST = handler;
export const DELETE = handler;
export const OPTIONS = handler;
