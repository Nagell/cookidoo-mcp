// The addresses behind the settings page, as in docs/account-contract.md.

import { randomUUID } from "node:crypto";
import type { Context, Hono } from "hono";
import { z } from "zod";
import { DatabaseUnavailableError } from "../../accounts/database.js";
import type { Account, AccountStore } from "../../accounts/store.js";
import { decryptTokens } from "../../accounts/token-encryption.js";
import type { ConnectionAccess } from "../../auth/access.js";
import { readTicket } from "../../auth/tickets.js";
import { tryRevoke } from "../../cookidoo/auth.js";
import { findSite } from "../../cookidoo/sites.js";
import type { AppDeps, AppEnv } from "../deps.js";
import { startLogin, type Login } from "../login/request.js";
import { fromOwnPage, noStore, pageInfo, readJson } from "../pages.js";
import { endVisit, readVisit, setVisit, type Visit } from "./visit.js";

const ticketBody = z.object({ ticket: z.string() });
const siteBody = z.object({ site: z.string() });
const disconnectBody = z.object({ connection: z.string().min(1) });
const deleteBody = z.object({ confirm: z.literal(true) });

const invalidInput = (c: Context) => c.json({ error: "invalid_input" }, 400);

export function mountAccount(app: Hono<AppEnv>, deps: AppDeps): void {
  const { config } = deps;
  const ownPage = fromOwnPage(config);

  const refused = (c: Context) => c.json({ error: "login_required" }, 401);
  const loginRequired = (c: Context) => {
    endVisit(c, config);
    return refused(c);
  };
  const settings = ({ email, site, connections }: Account, current: string | undefined) => ({
    email,
    site,
    sites: pageInfo(config).sites,
    connections: connections.map(({ id, clientName, createdAt, lastUsedAt, expired }) => ({
      id,
      name: clientName,
      created_at: createdAt,
      last_used_at: lastUsedAt,
      status: expired ? "expired" : "active",
      current: id === current,
    })),
    operator: config.operator,
    repo_url: config.repoUrl,
  });

  app.use("/account/*", noStore);
  // The address the texts name. Vercel may answer it with the page itself.
  app.get("/account", (c) => c.redirect("/account/"));

  app.get("/account/session", async (c) => {
    const visit = await readVisit(c, config);
    const account = visit && (await deps.accounts().getAccount(visit.user));
    return account ? c.json(settings(account, visit.access?.connection)) : loginRequired(c);
  });

  app.post("/account/session", ownPage, async (c) => {
    const body = ticketBody.safeParse(await readJson(c)).data;
    if (!body) return invalidInput(c);
    const ticket = await readTicket(config.keys, body.ticket);
    // A bad ticket says nothing about a visit that is open in another tab, so that one goes on.
    if (!ticket) return refused(c);
    const { user, connection } = ticket.access;
    const accounts = deps.accounts();
    // Read first: a ticket is only used up when there is an answer to give for it.
    const account = await accounts.getAccount(user);
    if (!account?.connections.some(({ id }) => id === connection)) return refused(c);
    if (!(await accounts.useTicket(ticket.id, ticket.expiresAt))) return refused(c);
    await setVisit(c, config, { user, access: ticket.access });
    return c.json(settings(account, connection));
  });

  app.post("/account/site", ownPage, async (c) => {
    const visit = await readVisit(c, config);
    if (!visit) return loginRequired(c);
    const site = findSite(siteBody.safeParse(await readJson(c)).data?.site);
    if (!site) return invalidInput(c);
    return (await deps.accounts().setSite(visit.user, site.id)) ? c.json({ site: site.id }) : loginRequired(c);
  });

  app.post("/account/disconnect", ownPage, async (c) => {
    const visit = await readVisit(c, config);
    if (!visit) return loginRequired(c);
    const body = disconnectBody.safeParse(await readJson(c)).data;
    if (!body) return invalidInput(c);
    // Postgres refuses some characters, and our ids have none of them.
    if (!/^[\w-]{1,64}$/.test(body.connection)) return c.json({ error: "not_found" }, 404);
    const accounts = deps.accounts();
    const access = visit.access?.connection === body.connection ? visit.access : undefined;
    const refreshToken = access && (await takeRefreshToken(accounts, access));
    if (!(await accounts.disconnect(visit.user, body.connection))) return c.json({ error: "not_found" }, 404);
    const revoked = refreshToken !== undefined && (await tryRevoke(deps.endpoints, refreshToken));
    // The key has nothing left to open; the visit goes on without it.
    if (access) await setVisit(c, config, { user: visit.user, exp: visit.exp });
    return c.json({ cookidoo_key: revoked ? "revoked" : "expires" });
  });

  app.post("/account/delete", ownPage, async (c) => {
    const visit = await readVisit(c, config);
    if (!visit) return loginRequired(c);
    if (!deleteBody.safeParse(await readJson(c)).success) return invalidInput(c);
    const accounts = deps.accounts();
    const account = await accounts.getAccount(visit.user);
    if (!account) return loginRequired(c);
    const current = visit.access?.connection;
    const refreshToken = visit.access && (await takeRefreshToken(accounts, visit.access));
    await accounts.deleteUser(visit.user);
    endVisit(c, config);
    // Keys whose login has ended are dead at Cookidoo already.
    const live = account.connections.filter(({ expired }) => !expired);
    const revoked = refreshToken !== undefined && (await tryRevoke(deps.endpoints, refreshToken));
    return c.json({ cookidoo_key: live.every(({ id }) => id === current && revoked) ? "revoked" : "expires" });
  });

  app.post("/account/logout", ownPage, async (c) => {
    if (!(await readVisit(c, config))) return loginRequired(c);
    endVisit(c, config);
    return c.json({});
  });

  // Opened as a page. From another site the browser sends no visit cookie along, so at most an
  // ordinary login starts.
  app.get("/account/login", async (c) => {
    const visit = c.req.query("renew") === "1" ? await readVisit(c, config) : undefined;
    const login = await renewal(deps.accounts, visit);
    return c.redirect((await startLogin(c, config, login)) ?? "/account/");
  });
}

// A login again for the connection of this visit, or an ordinary one if there is none.
async function renewal(accounts: AppDeps["accounts"], visit: Visit | undefined): Promise<Login> {
  if (!visit?.access) return { purpose: "account" };
  const { access } = visit;
  try {
    const account = await accounts().getAccount(visit.user);
    if (!account?.connections.some(({ id }) => id === access.connection)) return { purpose: "account" };
    return { purpose: "renew", access, email: account.email, site: account.site };
  } catch (e) {
    if (!(e instanceof DatabaseUnavailableError)) throw e;
    // The database may be awake by the time the form is sent, and it is asked again then.
    return { purpose: "renew", access };
  }
}

// The refresh token of a connection that is about to be deleted, to revoke it afterwards.
// Taking the lease makes sure that it is the newest one and no other instance replaces it.
// Undefined while another instance refreshes: that one then finds the connection gone and
// revokes its new token itself.
async function takeRefreshToken(accounts: AccountStore, { user, connection, key }: ConnectionAccess): Promise<string | undefined> {
  const lease = await accounts.takeLease(user, connection, randomUUID());
  if (lease.status !== "taken") return undefined;
  const tokens = await decryptTokens(key, connection, lease.connection.tokens).catch(() => undefined);
  return tokens?.refreshToken;
}
