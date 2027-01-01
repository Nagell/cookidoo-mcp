// What a successful Cookidoo login leads to, for each of the three purposes.

import { randomUUID } from "node:crypto";
import type { Context } from "hono";
import { sealTokens } from "../../accounts/connection-session.js";
import { DatabaseUnavailableError } from "../../accounts/database.js";
import type { AccountStore } from "../../accounts/store.js";
import { createConnectionKey } from "../../accounts/token-encryption.js";
import { seal } from "../../auth/tokens.js";
import { refreshTokenEnd, tryRevoke } from "../../cookidoo/auth.js";
import type { CookidooLogin } from "../../cookidoo/login.js";
import { setVisit } from "../account/visit.js";
import type { AppDeps } from "../deps.js";
import { CODE_TTL, redirectToClient } from "../oauth/shared.js";
import type { LoginRequest } from "./request.js";

type Result = { redirect: string } | { error: "request_expired" | "different_account" | "nothing_stored" };

export async function finishLogin(
  c: Context,
  deps: AppDeps,
  accounts: AccountStore,
  { login: request, ...use }: LoginRequest,
  login: CookidooLogin & { email: string },
  siteId: string,
): Promise<Result> {
  const { config, endpoints } = deps;
  // Every way out that certainly did not store the new Cookidoo tokens revokes them, also an error.
  let stored = false;
  // Each of the three writes also marks the login as used. It saves nothing if the same login was
  // finished in the meantime, for example by a double click.
  const sealLogin = async (access: { connection: string; key: string }) =>
    sealTokens(access, login, await refreshTokenEnd(await endpoints(), login.refreshToken));
  try {
    // Checked before the login counts as used, so the user can try again with the right account.
    if (request.purpose === "renew" && request.access.user !== login.accountId) return { error: "different_account" };

    if (request.purpose === "connect") {
      const access = { connection: randomUUID(), key: createConnectionKey() };
      const user = await accounts.link(
        {
          user: { id: login.accountId, email: login.email, site: siteId },
          connection: { id: access.connection, clientName: request.client_name, ...(await sealLogin(access)) },
        },
        use,
      );
      if (!user) return { error: "request_expired" };
      stored = true;
      const { client_id, redirect_uri, code_challenge, state } = request;
      const code = await seal(config.keys, "code", { jti: randomUUID(), client_id, redirect_uri, code_challenge, user: user.id, ...access }, { ttlSeconds: CODE_TTL });
      return { redirect: redirectToClient(config, redirect_uri, { code, state }) };
    }

    if (request.purpose === "renew") {
      const { access } = request;
      stored = await accounts.renewConnection(access.user, access.connection, login.email, await sealLogin(access), use);
      // Also when it was disconnected in the meantime: only the AI app can start a new connection.
      if (!stored) return { error: "request_expired" };
      await setVisit(c, config, { user: access.user, access });
      return { redirect: `${config.baseUrl}/account/` };
    }

    // For the settings page the login only proves who the user is, so nothing is stored.
    const result = await accounts.updateEmail(login.accountId, login.email, use);
    if (result !== "updated") return { error: result === "used" ? "request_expired" : "nothing_stored" };
    await setVisit(c, config, { user: login.accountId });
    return { redirect: `${config.baseUrl}/account/` };
  } catch (e) {
    // The database stopped answering while saving, so nobody knows whether it saved. Revoking
    // could end a login that is in use; if nothing was saved, no copy of the tokens is left.
    if (e instanceof DatabaseUnavailableError && request.purpose !== "account") stored = true;
    throw e;
  } finally {
    if (!stored) await tryRevoke(endpoints, login.refreshToken);
  }
}
