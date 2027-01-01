// What the server keeps about users and their connections. Implemented for Postgres in
// postgres-store.ts and in memory for tests; both pass the same tests.
//
// Every method can throw DatabaseUnavailableError. Every method about a connection takes the
// user's id too and treats somebody else's connection like one that does not exist.

import type { AttemptHashes } from "./attempt-hashes.js";

// As long as a function can run, so a lease never ends while its owner still works.
export const LEASE_SECONDS = 60;
// last_used_at is only written again after this time, so not every request writes.
export const LAST_USED_STEP_SECONDS = 5 * 60;
// How long an account without a connection is kept after its last change, so the cleanup
// cannot remove a user who is logging in at that moment.
export const EMPTY_USER_GRACE_SECONDS = 60 * 60;
export const ENDED_CONNECTION_DAYS = 30;
export const ATTEMPTS_KEPT_SECONDS = 60 * 60;

export const LOGIN_LIMITS = {
  perEmail: { max: 5, seconds: 15 * 60 },
  perIp: { max: 10, seconds: 15 * 60 },
  server: { max: 100, seconds: 60 * 60 },
} as const;

export interface User {
  id: string;
  email: string;
  // Country and locale in one, such as "de-DE".
  site: string;
}

export interface ConnectionInfo {
  id: string;
  clientName: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  // The Cookidoo login has ended; only a new login helps.
  expired: boolean;
}

export interface Connection extends ConnectionInfo {
  userId: string;
  // The user's site, which all of their connections share.
  site: string;
  // Encrypted, see token-encryption.ts.
  tokens: string;
  refreshExpiresAt: Date;
}

export interface Account extends User {
  connections: ConnectionInfo[];
}

export interface StoredTokens {
  tokens: string;
  refreshExpiresAt: Date;
}

export interface NewLink {
  // For a known user, the email is updated and the saved site stays.
  user: User;
  // The id is made by the caller (randomUUID), because it is also inside the encrypted tokens.
  connection: StoredTokens & { id: string; clientName: string };
}

// A login on the login page works once. It is marked as used in the same transaction as what it
// saves, so if saving fails, the user can send the form again.
export interface LoginUse {
  ticketId: string;
  expiresAt: Date;
}

export type Lease =
  // The connection as it is now: another instance may just have saved newer tokens.
  | { status: "taken"; connection: Connection }
  // Another instance is refreshing.
  | { status: "busy" }
  | { status: "gone" };

export type AttemptResult = { allowed: true } | { allowed: false; retryAfterSeconds: number };

export interface CleanupResult {
  attempts: number;
  tickets: number;
  connections: number;
  users: number;
}

export interface AccountStore {
  // Saves a successful login from an AI client; returns the user with the site that counts, or
  // null if the login was used before.
  link(link: NewLink, login: LoginUse): Promise<User | null>;
  // Updates the email after a login that creates no connection. Also uses up the login of an
  // unknown user.
  updateEmail(userId: string, email: string, login: LoginUse): Promise<"updated" | "unknown" | "used">;
  getAccount(userId: string): Promise<Account | null>;
  setSite(userId: string, site: string): Promise<boolean>;
  // Deletes the user and all connections. Login attempts stay, or this would reset the limits.
  deleteUser(userId: string): Promise<void>;

  // For a request from an AI client: also notes that the connection was used.
  useConnection(userId: string, connectionId: string): Promise<Connection | null>;
  getConnection(userId: string, connectionId: string): Promise<Connection | null>;
  // New tokens after a new login for the same connection. Ends a running lease, so a
  // refresh of the old login cannot overwrite them. False if the connection is gone or the
  // login was used before; the tokens are then not stored.
  renewConnection(userId: string, connectionId: string, email: string, tokens: StoredTokens, login: LoginUse): Promise<boolean>;
  // False if there is no such connection.
  disconnect(userId: string, connectionId: string): Promise<boolean>;

  // `owner` is a random id per request; only the owner can save, release or mark.
  takeLease(userId: string, connectionId: string, owner: string): Promise<Lease>;
  // False if the connection is gone or the lease now belongs to someone else. The new tokens
  // are then not stored anywhere, so the caller revokes them.
  saveTokens(userId: string, connectionId: string, owner: string, tokens: StoredTokens): Promise<boolean>;
  markExpired(userId: string, connectionId: string, owner: string): Promise<boolean>;
  releaseLease(userId: string, connectionId: string, owner: string): Promise<void>;

  // Counts a login before Cookidoo is contacted. A refused one is not counted, so that
  // trying again and again does not lock a user out for longer.
  recordAttempt(attempt: AttemptHashes): Promise<AttemptResult>;
  // True for the first use only. For links from the chat and authorization codes; the caller
  // checks the ticket itself, including its expiry.
  useTicket(ticketId: string, expiresAt: Date): Promise<boolean>;
  // Only looks, for a login that may be tried again until it succeeds.
  isTicketUsed(ticketId: string): Promise<boolean>;

  // For the daily job.
  cleanUp(): Promise<CleanupResult>;
}
