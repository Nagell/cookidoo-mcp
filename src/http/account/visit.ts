// The session of the settings page: a sealed cookie for 15 minutes (design D7). Logging out
// only deletes the cookie.

import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { accessSchema, type ConnectionAccess } from "../../auth/access.js";
import { seal, unseal } from "../../auth/tokens.js";
import type { ServerConfig } from "../../config/env.js";
import { pageCookie } from "../pages.js";

const VISIT_TTL = 15 * 60;
const VISIT_COOKIE = "account_session";

const visitSchema = z.object({
  user: z.string().min(1),
  // Only after a link from the chat: the connection it belongs to, with its key.
  access: accessSchema.optional(),
  exp: z.number(),
});

export interface Visit {
  user: string;
  access?: ConnectionAccess | undefined;
  // Unix time in seconds.
  exp: number;
}

// `exp` keeps the end of a running visit; otherwise a new one starts.
export async function setVisit(c: Context, config: ServerConfig, { user, access, exp }: Omit<Visit, "exp"> & { exp?: number }): Promise<void> {
  const ttlSeconds = exp === undefined ? VISIT_TTL : Math.max(1, exp - Math.floor(Date.now() / 1000));
  const sealed = await seal(config.keys, "visit", { user, access }, { ttlSeconds });
  setCookie(c, VISIT_COOKIE, sealed, { ...pageCookie(config, "/account"), maxAge: ttlSeconds });
}

export async function readVisit(c: Context, config: ServerConfig): Promise<Visit | undefined> {
  const cookie = getCookie(c, VISIT_COOKIE);
  if (!cookie) return undefined;
  try {
    return visitSchema.parse(await unseal(config.keys, "visit", cookie));
  } catch {
    return undefined;
  }
}

export function endVisit(c: Context, config: ServerConfig): void {
  deleteCookie(c, VISIT_COOKIE, pageCookie(config, "/account"));
}
