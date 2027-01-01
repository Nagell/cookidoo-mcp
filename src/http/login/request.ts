// A login in progress: a sealed cookie per login, so that two open tabs do not mix (design D11).

import { randomBytes } from "node:crypto";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { accessSchema } from "../../auth/access.js";
import { seal, unseal } from "../../auth/tokens.js";
import type { ServerConfig } from "../../config/env.js";
import { pageCookie } from "../pages.js";

const LOGIN_TTL = 10 * 60;
// Browsers drop a cookie above 4096 bytes without a word, name and attributes included.
const MAX_COOKIE_CHARS = 3_800;

// The purpose decides what a successful login leads to, and each one has only its own fields:
// a login for the settings page has no client that could get a code.
const loginSchema = z.discriminatedUnion("purpose", [
  z.object({
    purpose: z.literal("connect"),
    client_id: z.string(),
    client_name: z.string(),
    redirect_uri: z.string(),
    code_challenge: z.string(),
    state: z.string().optional(),
  }),
  z.object({
    purpose: z.literal("renew"),
    access: accessSchema,
    // To fill in the form; missing if the database did not answer.
    email: z.string().optional(),
    site: z.string().optional(),
  }),
  z.object({ purpose: z.literal("account") }),
]);

export type Login = z.infer<typeof loginSchema>;

export interface LoginRequest {
  // For AccountStore.useTicket: a login works only once.
  ticketId: string;
  expiresAt: Date;
  login: Login;
}

// `r` also becomes part of a cookie name.
const LOGIN_ID = /^[\w-]{22}$/;
const cookieName = (r: string) => `login_${r}`;

// Sets the cookie and returns the address of the login page; undefined if the request is too
// long for a cookie.
export async function startLogin(c: Context, config: ServerConfig, login: Login): Promise<string | undefined> {
  const r = randomBytes(16).toString("base64url");
  const sealed = await seal(config.keys, "login", { ...login, r }, { ttlSeconds: LOGIN_TTL });
  if (sealed.length > MAX_COOKIE_CHARS) return undefined;
  setCookie(c, cookieName(r), sealed, { ...pageCookie(config, "/login"), maxAge: LOGIN_TTL });
  return `/login/?r=${r}`;
}

// The login of `?r=`, or undefined if its cookie is missing, forged, too old or of another login.
export async function readLogin(c: Context, config: ServerConfig): Promise<LoginRequest | undefined> {
  const r = c.req.query("r") ?? "";
  const cookie = LOGIN_ID.test(r) ? getCookie(c, cookieName(r)) : undefined;
  if (!cookie) return undefined;
  try {
    const claims = await unseal(config.keys, "login", cookie);
    if (claims.r !== r || !claims.exp) return undefined;
    return { ticketId: `login:${r}`, expiresAt: new Date(claims.exp * 1000), login: loginSchema.parse(claims) };
  } catch {
    return undefined;
  }
}

export function endLogin(c: Context, config: ServerConfig): void {
  deleteCookie(c, cookieName(c.req.query("r") ?? ""), pageCookie(config, "/login"));
}
