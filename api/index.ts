// Vercel entry point: every route without a file in public/ is rewritten here (see vercel.json).

import { handle } from "hono/vercel";
import { neonExecutor } from "../src/accounts/neon.js";
import { postgresStore } from "../src/accounts/postgres-store.js";
import { loadConfig } from "../src/config/env.js";
import { keepEndpoints } from "../src/cookidoo/auth.js";
import { createApp } from "../src/http/app.js";

const config = loadConfig();
// Shared while the instance is warm; neither holds data of a user.
const executor = neonExecutor(config.databaseUrl);
const app = createApp({ config, accounts: () => postgresStore(executor), endpoints: keepEndpoints() });
const handler = handle(app);

export const GET = handler;
export const POST = handler;
export const DELETE = handler;
export const OPTIONS = handler;
