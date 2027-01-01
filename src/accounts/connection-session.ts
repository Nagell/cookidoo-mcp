// The Cookidoo tokens of one connection during one request: decrypts what is stored and
// refreshes it when needed, at most once at a time over all instances (design D6).

import { randomUUID } from "node:crypto";
import { EXPIRY_MARGIN_MS, REFRESH_TOKEN_TTL_MS } from "../constants/cookidoo.js";
import type { ConnectionAccess } from "../auth/access.js";
import { refreshTokenEnd, refreshTokens, tryRevoke, type EndpointSource, type Tokens } from "../cookidoo/auth.js";
import { RefreshRefusedError } from "../cookidoo/errors.js";
import type { AccessTokenSource } from "../cookidoo/session.js";
import { DatabaseUnavailableError } from "./database.js";
import type { AccountStore, Connection, StoredTokens } from "./store.js";
import { decryptTokens, encryptTokens, TokensUnreadableError, type CookidooTokens } from "./token-encryption.js";

// A Vercel function ends after this time (maxDuration in vercel.json).
export const FUNCTION_LIMIT_MS = 60_000;
// The refresh (10 s) and the database's whole budget for saving (15 s). With less time left,
// the function could end in between, and the new refresh token would be lost.
const REFRESH_NEEDS_MS = 25_000;
// How long to wait for the refresh of another instance.
const LEASE_WAIT_MS = 20_000;
const LEASE_POLL_MS = 700;

// A tool call that cannot go on because of the connection. The message is for the AI client,
// without a full stop, because a tool may add a sentence.
export class ConnectionError extends Error {
  override name = "ConnectionError";
}

const tryAgain = () => new ConnectionError("The Cookidoo login is being renewed. Try again in a minute");
const gone = () => new ConnectionError("This connection was removed. The user has to connect Cookidoo again in the AI app");

export interface SessionDeps {
  store: AccountStore;
  // For saving new tokens: a new store has the full time to wait for the database again, even if
  // this request has used up most of its own.
  newStore: () => AccountStore;
  access: ConnectionAccess;
  // The row this request already read.
  connection: Connection;
  endpoints: EndpointSource;
  // Link to the settings page, for a login that has ended.
  accountLink: () => Promise<string>;
  // When the request began, in milliseconds since 1970.
  startedAt: number;
}

// What the database keeps of new tokens.
export async function sealTokens({ key, connection }: Pick<ConnectionAccess, "key" | "connection">, tokens: Tokens, refreshEnd: number): Promise<StoredTokens> {
  const { accessToken, refreshToken, expiresAt } = tokens;
  return {
    tokens: await encryptTokens(key, connection, { accessToken, refreshToken, accessExpiresAt: expiresAt }),
    refreshExpiresAt: new Date(refreshEnd),
  };
}

export class ConnectionSession implements AccessTokenSource {
  private connection: Connection;
  private running: Promise<string> | undefined;

  constructor(private readonly deps: SessionDeps) {
    this.connection = deps.connection;
  }

  async accessToken(rejected?: string): Promise<string> {
    const tokens = await this.read(this.connection);
    if (isUsable(tokens, rejected)) return tokens.accessToken;
    this.running ??= this.renew(rejected).finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private async read(connection: Connection): Promise<CookidooTokens> {
    try {
      return await decryptTokens(this.deps.access.key, connection.id, connection.tokens);
    } catch (e) {
      // Tokens this key cannot open are as good as none; a new login replaces them.
      if (e instanceof TokensUnreadableError) throw await this.loginEnded();
      throw e;
    }
  }

  private async renew(rejected: string | undefined): Promise<string> {
    const { store, access } = this.deps;
    const owner = randomUUID();
    const waitUntil = Date.now() + LEASE_WAIT_MS;
    for (;;) {
      const lease = await store.takeLease(access.user, access.connection, owner);
      if (lease.status === "gone") throw gone();
      if (lease.status === "taken") {
        this.connection = lease.connection;
        break;
      }
      // Another instance may have saved its tokens already and only be finishing.
      this.connection = await this.reload();
      const tokens = await this.read(this.connection);
      if (isUsable(tokens, rejected)) return tokens.accessToken;
      if (Date.now() >= waitUntil) throw tryAgain();
      await new Promise((resolve) => setTimeout(resolve, LEASE_POLL_MS * (1 + Math.random())));
    }
    try {
      const tokens = await this.read(this.connection);
      if (isUsable(tokens, rejected)) return tokens.accessToken;
      if (this.connection.expired) throw await this.loginEnded();
      return await this.refresh(tokens, owner);
    } finally {
      // Not needed for a correct result: the lease also ends by itself.
      await store.releaseLease(access.user, access.connection, owner).catch(() => undefined);
    }
  }

  private async refresh(old: CookidooTokens, owner: string): Promise<string> {
    const { access, endpoints, startedAt } = this.deps;
    const oidc = await endpoints();
    if (startedAt + FUNCTION_LIMIT_MS - Date.now() < REFRESH_NEEDS_MS) throw tryAgain();
    let fresh: Tokens;
    try {
      fresh = await refreshTokens(oidc, old.refreshToken);
    } catch (e) {
      if (e instanceof RefreshRefusedError) return this.afterRefusal(old, owner);
      throw e;
    }
    // The old refresh token is dead from here on, so the new one is saved first, with the usual
    // 30 days, and only then is Cookidoo asked for the exact end.
    //
    // If the database fails while saving, nobody knows whether it saved. The tokens are then not
    // revoked: if they were saved, the connection goes on, and if not, no copy is left.
    const saving = this.deps.newStore();
    const save = async (refreshEnd: number) => {
      const stored = await sealTokens(access, fresh, refreshEnd);
      if (!(await saving.saveTokens(access.user, access.connection, owner, stored))) {
        // The connection was deleted or has a new login, so nothing keeps these tokens.
        await tryRevoke(endpoints, fresh.refreshToken);
        await this.reload();
        throw tryAgain();
      }
      this.connection = { ...this.connection, ...stored, expired: false };
    };
    await save(Date.now() + REFRESH_TOKEN_TTL_MS);
    try {
      await save(await refreshTokenEnd(oidc, fresh.refreshToken));
    } catch (e) {
      // The tokens are saved already, only the exact end is missing.
      if (!(e instanceof DatabaseUnavailableError)) throw e;
    }
    return fresh.accessToken;
  }

  // Cookidoo refused the refresh token. That is no problem if newer tokens are stored by now.
  private async afterRefusal(old: CookidooTokens, owner: string): Promise<string> {
    const { store, access } = this.deps;
    this.connection = await this.reload();
    const stored = await this.read(this.connection);
    if (stored.refreshToken !== old.refreshToken) {
      if (isUsable(stored, old.accessToken)) return stored.accessToken;
      throw tryAgain();
    }
    // False when a new login replaced the tokens at this very moment.
    if (!(await store.markExpired(access.user, access.connection, owner))) throw tryAgain();
    throw await this.loginEnded();
  }

  private async reload(): Promise<Connection> {
    const connection = await this.deps.store.getConnection(this.deps.access.user, this.deps.access.connection);
    if (!connection) throw gone();
    return connection;
  }

  // The link is not the last word of the text, so that no full stop ends up in it.
  private async loginEnded(): Promise<ConnectionError> {
    const link = await this.deps.accountLink();
    return new ConnectionError(
      `The user's Cookidoo login has ended. Ask the user to open ${link} in a browser and log in again there (the link works once, for 15 minutes, and should not be shared). Afterwards try again; the AI app does not have to be connected again`,
    );
  }
}

function isUsable(tokens: CookidooTokens, rejected: string | undefined): boolean {
  return tokens.accessToken !== rejected && Date.now() < tokens.accessExpiresAt - EXPIRY_MARGIN_MS;
}
