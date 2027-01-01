// /login/session: the address behind the login page, as in docs/login-contract.md.

import type { Context, Hono } from "hono";
import { z } from "zod";
import { hashAttempt } from "../../accounts/attempt-hashes.js";
import { LOGIN_TOTAL_TIMEOUT_MS } from "../../constants/cookidoo.js";
import { CookidooError, InvalidCredentialsError, logCookidooFailure } from "../../cookidoo/errors.js";
import { loginToCookidoo, type Credentials } from "../../cookidoo/login.js";
import { findSite } from "../../cookidoo/sites.js";
import type { AppDeps, AppEnv } from "../deps.js";
import { isLoopback } from "../oauth/shared.js";
import { clientAddress, fromOwnPage, noStore, pageInfo, readJson } from "../pages.js";
import { finishLogin } from "./finish.js";
import { endLogin, readLogin, type Login } from "./request.js";

// Only the rough shape, because Cookidoo decides which addresses exist: something, one @ and a
// domain, without spaces. A name in quotation marks may contain both.
const EMAIL = /^(?:[^\s@"]+|".+")@[^\s@]+$/u;

// Control characters cannot be part of an email, and Postgres refuses some of them.
const formSchema = z.object({
  email: z.string().trim().min(1).max(254).regex(/^\P{C}+$/u).regex(EMAIL),
  // As typed, never trimmed.
  password: z.string().min(1).max(1_000),
  site: z.string(),
});

const STATUS = {
  invalid_input: 400,
  invalid_credentials: 401,
  nothing_stored: 404,
  different_account: 409,
  request_expired: 410,
  cookidoo_unavailable: 502,
} as const;

const fail = (c: Context, error: keyof typeof STATUS) => c.json({ error }, STATUS[error]);

// Where the browser goes after the login. The client's own name is not shown, because anyone
// can register with any name.
function targetOf(login: Login): { kind: "web" | "local" | "account"; host: string | null } {
  if (login.purpose !== "connect") return { kind: "account", host: null };
  const url = new URL(login.redirect_uri);
  return isLoopback(url) ? { kind: "local", host: null } : { kind: "web", host: url.host };
}

export function mountLogin(app: Hono<AppEnv>, deps: AppDeps): void {
  const { config, endpoints } = deps;
  app.use("/login/*", noStore);

  // Without the database, so the page opens at once even while it sleeps.
  app.get("/login/session", async (c) => {
    const request = await readLogin(c, config);
    if (!request) return fail(c, "request_expired");
    const { login } = request;
    const { email, site } = login.purpose === "renew" ? login : {};
    return c.json({ purpose: login.purpose, target: targetOf(login), email: email ?? null, site: site ?? null, ...pageInfo(config) });
  });

  app.post("/login/session", fromOwnPage(config), async (c) => {
    const request = await readLogin(c, config);
    if (!request) return fail(c, "request_expired");
    const form = formSchema.safeParse(await readJson(c)).data;
    const site = findSite(form?.site);
    if (!form || !site) return fail(c, "invalid_input");

    const accounts = deps.accounts();
    // Deleting the cookie does not stop a copy of it, so the database remembers finished logins.
    if (await accounts.isTicketUsed(request.ticketId)) return fail(c, "request_expired");
    const attempt = await accounts.recordAttempt(hashAttempt(config.keys, form.email, clientAddress(c)));
    if (!attempt.allowed) return c.json({ error: "too_many_attempts", retry_after_s: attempt.retryAfterSeconds }, 429);

    const credentials: Credentials = { email: form.email, password: form.password, site };
    let login;
    try {
      const start = Date.now();
      const oidc = await endpoints();
      login = await loginToCookidoo(oidc, credentials, LOGIN_TOTAL_TIMEOUT_MS - (Date.now() - start));
    } catch (e) {
      if (!(e instanceof CookidooError)) throw e;
      logCookidooFailure("login", e);
      return fail(c, e instanceof InvalidCredentialsError ? "invalid_credentials" : "cookidoo_unavailable");
    }

    // The ID token names the email in practice. If it ever does not, the typed one is right too:
    // Cookidoo has just accepted it for this account.
    const email = login.email ?? form.email;
    const result = await finishLogin(c, deps, accounts, request, { ...login, email }, site.id);
    if ("error" in result) return fail(c, result.error);
    endLogin(c, config);
    return c.json(result);
  });
}
