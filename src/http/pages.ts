// What the addresses behind the login page and the settings page share. The pages themselves are
// static files; the answers follow docs/login-contract.md and docs/account-contract.md.

import { isIPv6 } from "node:net";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { ServerConfig } from "../config/env.js";
import { SITES } from "../cookidoo/sites.js";

const MAX_BODY_BYTES = 16 * 1024;

// Both pages show these.
export const pageInfo = ({ operator, repoUrl }: ServerConfig) => ({
  sites: SITES.map(({ id, name }) => ({ id, name })),
  operator,
  repo_url: repoUrl,
});

export const noStore: MiddlewareHandler = async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
};

// For every request that changes something: JSON from a page of this server. Another site can
// send neither this Origin nor, without asking first (CORS), this content type.
export function fromOwnPage(config: ServerConfig): MiddlewareHandler {
  const limit = bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: "too_large" }, 413) });
  return async (c, next) => {
    if (c.req.header("Origin") !== config.baseUrl) return c.json({ error: "forbidden" }, 403);
    const type = c.req.header("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (type !== "application/json") return c.json({ error: "unsupported_media_type" }, 415);
    return limit(c, next);
  };
}

export const readJson = (c: Context): Promise<unknown> => c.req.json().catch(() => undefined);

// Cookies of the two pages: not readable by scripts and never sent along from another site.
// Without https there is only a server on the same computer, where browsers refuse Secure.
export const pageCookie = (config: ServerConfig, path: "/login" | "/account") =>
  ({ httpOnly: true, secure: config.baseUrl.startsWith("https://"), sameSite: "Strict", path }) as const;

// The address that login attempts are counted under.
//
// Vercel overwrites x-forwarded-for with the address that connected to it, so a client cannot
// choose the value (https://vercel.com/docs/headers/request-headers). Should a host only append
// to it, the last entry is still the one the host saw itself. Without the header (a local
// server) all requests count as one address.
//
// A single customer usually has a whole /64 of IPv6 addresses, so these count as one.
export function clientAddress(c: Context): string {
  const address = c.req.header("X-Forwarded-For")?.split(",").at(-1)?.trim();
  if (!address) return "unknown";
  if (!isIPv6(address)) return address;
  // The URL parser writes every IPv6 address in one form, with "::" for the longest run of zeros.
  const [head = "", tail] = new URL(`http://[${address.split("%", 1)[0]}]`).hostname.slice(1, -1).split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const end = tail ? tail.split(":") : [];
    groups.push(...Array<string>(8 - groups.length - end.length).fill("0"), ...end);
  }
  // An IPv4 address in IPv6 form keeps its own count.
  if (groups.slice(0, 6).join(":") === "0:0:0:0:0:ffff") return groups.join(":");
  return `${groups.slice(0, 4).join(":")}::/64`;
}
