// The account store in Postgres. Times come from the database, so that all instances share
// one clock. Every write can run twice with the same result, because an answer can get lost
// after the write (see Database).

import { randomUUID } from "node:crypto";
import { Database, type Row, type SqlExecutor, type Statement } from "./database.js";
import {
  ATTEMPTS_KEPT_SECONDS,
  EMPTY_USER_GRACE_SECONDS,
  ENDED_CONNECTION_DAYS,
  LAST_USED_STEP_SECONDS,
  LEASE_SECONDS,
  LOGIN_LIMITS,
  type AccountStore,
  type Connection,
  type ConnectionInfo,
  type User,
} from "./store.js";

// Any fixed number: logins are counted one after the other under this lock.
const ATTEMPTS_LOCK = 7_265_002;

const INFO_COLUMNS = "c.id, c.client_name, c.created_at, c.last_used_at, c.refresh_expires_at <= now() AS expired";
const CONNECTION_COLUMNS = `${INFO_COLUMNS}, c.user_id, c.tokens, c.refresh_expires_at, u.site`;
const SELECT_CONNECTION = `SELECT ${CONNECTION_COLUMNS} FROM connections c JOIN users u ON u.id = c.user_id WHERE c.id = $1 AND c.user_id = $2`;

// Marks a ticket as used. Every use has its own id, and the first one stays in the row. So a
// repeated query after a lost answer still counts as the first use.
const useStatement = (ticketId: string, useId: string, expiresAt: Date): Statement => ({
  text: `INSERT INTO used_tickets (id, use_id, expires_at) VALUES ($1, $2, $3)
    ON CONFLICT (id) DO UPDATE SET use_id = used_tickets.use_id RETURNING use_id`,
  params: [ticketId, useId, expiresAt],
});
// For the statements after it in the same transaction: true only for the first use. Another
// transaction with the same ticket waits at useStatement until this one has ended.
const isFirstUse = (ticketId: string, useId: string) => `EXISTS (SELECT 1 FROM used_tickets WHERE id = ${ticketId} AND use_id = ${useId})`;

function toUser(row: Row): User {
  return { id: String(row.id), email: String(row.email), site: String(row.site) };
}

function toInfo(row: Row): ConnectionInfo {
  return {
    id: String(row.id),
    clientName: String(row.client_name),
    createdAt: new Date(row.created_at as Date),
    lastUsedAt: row.last_used_at === null ? null : new Date(row.last_used_at as Date),
    expired: row.expired === true,
  };
}

function toConnection(row: Row): Connection {
  return {
    ...toInfo(row),
    userId: String(row.user_id),
    site: String(row.site),
    tokens: String(row.tokens),
    refreshExpiresAt: new Date(row.refresh_expires_at as Date),
  };
}

// Make one per request: the 15 seconds of waiting for the database count per store.
export function postgresStore(executor: SqlExecutor, budgetMs?: number): AccountStore {
  const db = new Database(executor, budgetMs);

  async function getConnection(userId: string, connectionId: string): Promise<Connection | null> {
    const [row] = await db.query(SELECT_CONNECTION, [connectionId, userId]);
    return row ? toConnection(row) : null;
  }

  return {
    getConnection,

    async link({ user, connection }, { ticketId, expiresAt }) {
      const useId = randomUUID();
      const [, users] = await db.transaction([
        useStatement(ticketId, useId, expiresAt),
        {
          text: `INSERT INTO users (id, email, site) SELECT $1, $2, $3 WHERE ${isFirstUse("$4", "$5")}
            ON CONFLICT (id) DO UPDATE SET email = excluded.email, updated_at = now()
            RETURNING id, email, site`,
          params: [user.id, user.email, user.site, ticketId, useId],
        },
        {
          text: `INSERT INTO connections (id, user_id, client_name, tokens, refresh_expires_at)
            SELECT $1, $2, $3, $4, $5::timestamptz WHERE ${isFirstUse("$6", "$7")} ON CONFLICT (id) DO NOTHING`,
          params: [connection.id, user.id, connection.clientName, connection.tokens, connection.refreshExpiresAt, ticketId, useId],
        },
      ]);
      const [row] = users ?? [];
      return row ? toUser(row) : null;
    },

    async updateEmail(userId, email, { ticketId, expiresAt }) {
      const useId = randomUUID();
      const [used, updated] = await db.transaction([
        useStatement(ticketId, useId, expiresAt),
        {
          text: `UPDATE users SET email = $2, updated_at = now() WHERE id = $1 AND ${isFirstUse("$3", "$4")} RETURNING id`,
          params: [userId, email, ticketId, useId],
        },
      ]);
      if (used?.[0]?.use_id !== useId) return "used";
      return (updated ?? []).length > 0 ? "updated" : "unknown";
    },

    async getAccount(userId) {
      const [users, connections] = await db.transaction([
        { text: "SELECT id, email, site FROM users WHERE id = $1", params: [userId] },
        { text: `SELECT ${INFO_COLUMNS} FROM connections c WHERE c.user_id = $1 ORDER BY c.created_at, c.id`, params: [userId] },
      ]);
      const [row] = users ?? [];
      return row ? { ...toUser(row), connections: (connections ?? []).map(toInfo) } : null;
    },

    async setSite(userId, site) {
      const rows = await db.query("UPDATE users SET site = $2, updated_at = now() WHERE id = $1 RETURNING id", [userId, site]);
      return rows.length > 0;
    },

    // Connections first, the same order as in renewConnection and cleanUp, so they cannot
    // block each other.
    async deleteUser(userId) {
      await db.transaction([
        { text: "DELETE FROM connections WHERE user_id = $1", params: [userId] },
        { text: "DELETE FROM users WHERE id = $1", params: [userId] },
      ]);
    },

    async useConnection(userId, connectionId) {
      const [row] = await db.query(
        `WITH used AS (
          UPDATE connections SET last_used_at = now()
          WHERE id = $1 AND user_id = $2 AND (last_used_at IS NULL OR last_used_at < now() - make_interval(secs => $3::int))
        ) ${SELECT_CONNECTION}`,
        [connectionId, userId, LAST_USED_STEP_SECONDS],
      );
      return row ? toConnection(row) : null;
    },

    async renewConnection(userId, connectionId, email, { tokens, refreshExpiresAt }, { ticketId, expiresAt }) {
      const useId = randomUUID();
      const [, renewed] = await db.transaction([
        useStatement(ticketId, useId, expiresAt),
        {
          text: `UPDATE connections SET tokens = $3, refresh_expires_at = $4, lease_owner = NULL, lease_until = NULL
            WHERE id = $1 AND user_id = $2 AND ${isFirstUse("$5", "$6")} RETURNING id`,
          params: [connectionId, userId, tokens, refreshExpiresAt, ticketId, useId],
        },
        {
          text: `UPDATE users SET email = $3, updated_at = now()
            WHERE id = $2 AND EXISTS (SELECT 1 FROM connections WHERE id = $1 AND user_id = $2) AND ${isFirstUse("$4", "$5")}`,
          params: [connectionId, userId, email, ticketId, useId],
        },
      ]);
      return (renewed ?? []).length > 0;
    },

    // Looks first: if the answer to the DELETE is lost, the repeated one finds nothing,
    // and that must not read as "not found".
    async disconnect(userId, connectionId) {
      if (!(await getConnection(userId, connectionId))) return false;
      await db.query("DELETE FROM connections WHERE id = $1 AND user_id = $2", [connectionId, userId]);
      return true;
    },

    async takeLease(userId, connectionId, owner) {
      const [row] = await db.query(
        `UPDATE connections c SET lease_owner = $3, lease_until = now() + make_interval(secs => $4::int)
          FROM users u
          WHERE c.id = $1 AND c.user_id = $2 AND u.id = c.user_id
            AND (c.lease_until IS NULL OR c.lease_until <= now() OR c.lease_owner = $3)
          RETURNING ${CONNECTION_COLUMNS}`,
        [connectionId, userId, owner, LEASE_SECONDS],
      );
      if (row) return { status: "taken", connection: toConnection(row) };
      return { status: (await getConnection(userId, connectionId)) ? "busy" : "gone" };
    },

    // Does not release the lease: a repeated save would then look like a lost lease.
    async saveTokens(userId, connectionId, owner, { tokens, refreshExpiresAt }) {
      const rows = await db.query(
        `UPDATE connections SET tokens = $4, refresh_expires_at = $5
          WHERE id = $1 AND user_id = $2 AND lease_owner = $3 RETURNING id`,
        [connectionId, userId, owner, tokens, refreshExpiresAt],
      );
      return rows.length > 0;
    },

    async markExpired(userId, connectionId, owner) {
      const rows = await db.query(
        `UPDATE connections SET refresh_expires_at = least(refresh_expires_at, now())
          WHERE id = $1 AND user_id = $2 AND lease_owner = $3 RETURNING id`,
        [connectionId, userId, owner],
      );
      return rows.length > 0;
    },

    async releaseLease(userId, connectionId, owner) {
      await db.query(
        "UPDATE connections SET lease_owner = NULL, lease_until = NULL WHERE id = $1 AND user_id = $2 AND lease_owner = $3",
        [connectionId, userId, owner],
      );
    },

    // The lock makes counting and recording one step across all instances. The statements
    // after it start once it is held, so they see every earlier attempt.
    async recordAttempt({ emailHash, ipHash }) {
      const id = randomUUID();
      const { perEmail, perIp, server } = LOGIN_LIMITS;
      // When the limit is reached, one place becomes free as soon as the oldest attempt is too old.
      const freeAt = (where: string, max: string, seconds: string) =>
        `(SELECT min(at) + make_interval(secs => ${seconds}::int) FROM login_attempts
          WHERE ${where} AND at > statement_timestamp() - make_interval(secs => ${seconds}::int)
          HAVING count(*) >= ${max}::int)`;
      const [, , result] = await db.transaction([
        { text: "SELECT pg_advisory_xact_lock($1::bigint)", params: [ATTEMPTS_LOCK] },
        {
          text: `INSERT INTO login_attempts (id, email_hash, ip_hash, at)
            SELECT $1, $2, $3, statement_timestamp()
            WHERE ${freeAt("email_hash = $2", "$4", "$5")} IS NULL
              AND ${freeAt("ip_hash = $3", "$6", "$7")} IS NULL
              AND ${freeAt("true", "$8", "$9")} IS NULL
            ON CONFLICT (id) DO NOTHING`,
          params: [id, emailHash, ipHash, perEmail.max, perEmail.seconds, perIp.max, perIp.seconds, server.max, server.seconds],
        },
        {
          text: `SELECT EXISTS (SELECT 1 FROM login_attempts WHERE id = $1) AS allowed,
            ceil(extract(epoch FROM greatest(
              ${freeAt("email_hash = $2", "$4", "$5")},
              ${freeAt("ip_hash = $3", "$6", "$7")},
              ${freeAt("true", "$8", "$9")}
            ) - statement_timestamp()))::int AS retry_after`,
          params: [id, emailHash, ipHash, perEmail.max, perEmail.seconds, perIp.max, perIp.seconds, server.max, server.seconds],
        },
      ]);
      const [row] = result ?? [];
      if (row?.allowed === true) return { allowed: true };
      return { allowed: false, retryAfterSeconds: Math.max(1, Number(row?.retry_after ?? 1)) };
    },

    async useTicket(ticketId, expiresAt) {
      const useId = randomUUID();
      const [rows] = await db.transaction([useStatement(ticketId, useId, expiresAt)]);
      return rows?.[0]?.use_id === useId;
    },

    async isTicketUsed(ticketId) {
      return (await db.query("SELECT 1 FROM used_tickets WHERE id = $1", [ticketId])).length > 0;
    },

    async cleanUp() {
      const [attempts, tickets, connections, users] = await db.transaction([
        { text: "DELETE FROM login_attempts WHERE at < now() - make_interval(secs => $1::int) RETURNING 1", params: [ATTEMPTS_KEPT_SECONDS] },
        { text: "DELETE FROM used_tickets WHERE expires_at < now() RETURNING 1" },
        { text: "DELETE FROM connections WHERE refresh_expires_at < now() - make_interval(days => $1::int) RETURNING 1", params: [ENDED_CONNECTION_DAYS] },
        {
          text: `DELETE FROM users u WHERE u.updated_at < now() - make_interval(secs => $1::int)
            AND NOT EXISTS (SELECT 1 FROM connections c WHERE c.user_id = u.id) RETURNING 1`,
          params: [EMPTY_USER_GRACE_SECONDS],
        },
      ]);
      return {
        attempts: attempts?.length ?? 0,
        tickets: tickets?.length ?? 0,
        connections: connections?.length ?? 0,
        users: users?.length ?? 0,
      };
    },
  };
}
