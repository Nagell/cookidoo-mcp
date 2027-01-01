// Request middleware for the HTTP app.

import type { MiddlewareHandler } from "hono";
import { readAccess, type ConnectionAccess } from "../auth/access.js";
import { unseal } from "../auth/tokens.js";
import type { ServerConfig } from "../config/env.js";
import { RateLimitError } from "../domain/errors.js";
import type { AppDeps, AppEnv } from "./deps.js";

// Best-effort, per instance: at most `max` calls per user within `windowMs`.
export function createRateLimiter(max = 20, windowMs = 10 * 60_000) {
  const calls = new Map<string, number[]>();
  return (user: string) => {
    const now = Date.now();
    const recent = (calls.get(user) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      calls.set(user, recent);
      throw new RateLimitError(Math.ceil((windowMs - (now - recent[0]!)) / 1000));
    }
    recent.push(now);
    calls.set(user, recent);
  };
}

// Log method, path (never the query string: it carries codes and state)
// and status. No headers, no bodies.
export const requestLog: MiddlewareHandler = async (c, next) => {
  const started = Date.now();
  await next();
  console.log(JSON.stringify({ method: c.req.method, path: c.req.path, status: c.res.status, ms: Date.now() - started }));
};

// /mcp needs an access token from /token whose connection still exists; sets the variables of
// AppEnv. The connection is looked up every time, so disconnecting takes effect at once. If the
// database does not answer, this throws and app.ts answers 503: with a 401 the client would drop
// a working connection, and its key with it.
//
// Only POST carries messages. A GET would open an event stream that never sends anything, and
// clients open it again after every cut, which would keep the database awake. So everything else
// gets 405 before the lookup, but after the token check: a GET may be looking for the sign-in.
export function requireConnection({ config, accounts }: AppDeps): MiddlewareHandler<AppEnv> {
  const challenge = `Bearer resource_metadata="${config.baseUrl}/.well-known/oauth-protected-resource"`;
  return async (c, next) => {
    c.set("startedAt", Date.now());
    const header = c.req.header("Authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    const access = token ? await readAccessToken(config, token) : undefined;
    if (access && c.req.method !== "POST") {
      c.header("Allow", "POST");
      return c.json({ error: "method_not_allowed" }, 405);
    }
    const store = accounts();
    const connection = access && (await store.useConnection(access.user, access.connection));
    if (!connection) {
      c.header(
        "WWW-Authenticate",
        token ? `${challenge}, error="invalid_token"` : challenge,
      );
      return c.json({ error: "invalid_token" }, 401);
    }
    c.set("accounts", store);
    c.set("access", access);
    c.set("connection", connection);
    await next();
  };
}

async function readAccessToken(config: ServerConfig, token: string): Promise<ConnectionAccess | undefined> {
  try {
    return readAccess(await unseal(config.keys, "at", token, { audience: config.resource, issuer: config.baseUrl }));
  } catch {
    return undefined;
  }
}
