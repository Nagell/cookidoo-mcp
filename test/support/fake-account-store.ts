import { DatabaseUnavailableError } from "../../src/accounts/database.js";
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
  type StoredTokens,
  type User,
} from "../../src/accounts/store.js";

interface UserRow extends User {
  updatedAt: number;
}

interface ConnectionRow extends StoredTokens {
  id: string;
  userId: string;
  clientName: string;
  createdAt: number;
  lastUsedAt: number | null;
  lease: { owner: string; until: number } | null;
}

// In-memory stand-in for the Postgres store; passes the same tests. `advance` moves its
// clock forward, `setUnavailable` makes every call fail like a database that is down.
export function fakeAccountStore() {
  const users = new Map<string, UserRow>();
  const connections = new Map<string, ConnectionRow>();
  let attempts: Array<{ emailHash: string; ipHash: string; at: number }> = [];
  const tickets = new Map<string, number>();
  let offset = 0;
  let unavailable = false;

  const now = () => Date.now() + offset;
  const check = () => {
    if (unavailable) throw new DatabaseUnavailableError();
  };
  const find = (userId: string, connectionId: string) => {
    const row = connections.get(connectionId);
    return row?.userId === userId ? row : undefined;
  };
  const owned = (userId: string, connectionId: string, owner: string) => {
    const row = find(userId, connectionId);
    return row?.lease?.owner === owner ? row : undefined;
  };
  const toInfo = (row: ConnectionRow): ConnectionInfo => ({
    id: row.id,
    clientName: row.clientName,
    createdAt: new Date(row.createdAt),
    lastUsedAt: row.lastUsedAt === null ? null : new Date(row.lastUsedAt),
    expired: row.refreshExpiresAt.getTime() <= now(),
  });
  const toConnection = (row: ConnectionRow): Connection => ({
    ...toInfo(row),
    userId: row.userId,
    site: users.get(row.userId)?.site ?? "",
    tokens: row.tokens,
    refreshExpiresAt: new Date(row.refreshExpiresAt),
  });
  const toUser = ({ id, email, site }: UserRow): User => ({ id, email, site });
  const removeWhere = <T>(map: Map<string, T>, test: (value: T, key: string) => boolean) => {
    const keys = [...map].filter(([key, value]) => test(value, key)).map(([key]) => key);
    for (const key of keys) map.delete(key);
    return keys.length;
  };

  // True for the first use only.
  const use = (ticketId: string, expiresAt: Date) => {
    if (tickets.has(ticketId)) return false;
    tickets.set(ticketId, expiresAt.getTime());
    return true;
  };

  const store: AccountStore = {
    async link({ user, connection }, login) {
      check();
      if (!use(login.ticketId, login.expiresAt)) return null;
      const row: UserRow = { id: user.id, email: user.email, site: users.get(user.id)?.site ?? user.site, updatedAt: now() };
      users.set(user.id, row);
      if (!connections.has(connection.id)) {
        connections.set(connection.id, { ...connection, userId: user.id, createdAt: now(), lastUsedAt: null, lease: null });
      }
      return toUser(row);
    },
    async updateEmail(userId, email, login) {
      check();
      if (!use(login.ticketId, login.expiresAt)) return "used";
      const row = users.get(userId);
      if (row) Object.assign(row, { email, updatedAt: now() });
      return row ? "updated" : "unknown";
    },
    async getAccount(userId) {
      check();
      const row = users.get(userId);
      if (!row) return null;
      const own = [...connections.values()].filter((c) => c.userId === userId).sort((a, b) => a.createdAt - b.createdAt);
      return { ...toUser(row), connections: own.map(toInfo) };
    },
    async setSite(userId, site) {
      check();
      const row = users.get(userId);
      if (row) Object.assign(row, { site, updatedAt: now() });
      return row !== undefined;
    },
    async deleteUser(userId) {
      check();
      removeWhere(connections, (c) => c.userId === userId);
      users.delete(userId);
    },
    async useConnection(userId, connectionId) {
      check();
      const row = find(userId, connectionId);
      if (!row) return null;
      const before = toConnection(row);
      if (row.lastUsedAt === null || row.lastUsedAt < now() - LAST_USED_STEP_SECONDS * 1000) row.lastUsedAt = now();
      return before;
    },
    async getConnection(userId, connectionId) {
      check();
      const row = find(userId, connectionId);
      return row ? toConnection(row) : null;
    },
    async renewConnection(userId, connectionId, email, tokens, login) {
      check();
      if (!use(login.ticketId, login.expiresAt)) return false;
      const row = find(userId, connectionId);
      const user = users.get(userId);
      if (!row || !user) return false;
      Object.assign(row, tokens, { lease: null });
      Object.assign(user, { email, updatedAt: now() });
      return true;
    },
    async disconnect(userId, connectionId) {
      check();
      return find(userId, connectionId) !== undefined && connections.delete(connectionId);
    },
    async takeLease(userId, connectionId, owner) {
      check();
      const row = find(userId, connectionId);
      if (!row) return { status: "gone" };
      if (row.lease && row.lease.until > now() && row.lease.owner !== owner) return { status: "busy" };
      row.lease = { owner, until: now() + LEASE_SECONDS * 1000 };
      return { status: "taken", connection: toConnection(row) };
    },
    async saveTokens(userId, connectionId, owner, tokens) {
      check();
      const row = owned(userId, connectionId, owner);
      if (row) Object.assign(row, tokens);
      return row !== undefined;
    },
    async markExpired(userId, connectionId, owner) {
      check();
      const row = owned(userId, connectionId, owner);
      if (row) row.refreshExpiresAt = new Date(Math.min(row.refreshExpiresAt.getTime(), now()));
      return row !== undefined;
    },
    async releaseLease(userId, connectionId, owner) {
      check();
      const row = owned(userId, connectionId, owner);
      if (row) row.lease = null;
    },
    async recordAttempt({ emailHash, ipHash }) {
      check();
      const at = now();
      const waits = [
        { limit: LOGIN_LIMITS.perEmail, same: attempts.filter((a) => a.emailHash === emailHash) },
        { limit: LOGIN_LIMITS.perIp, same: attempts.filter((a) => a.ipHash === ipHash) },
        { limit: LOGIN_LIMITS.server, same: attempts },
      ].flatMap(({ limit, same }) => {
        const recent = same.map((a) => a.at).filter((t) => t > at - limit.seconds * 1000);
        return recent.length >= limit.max ? [Math.min(...recent) + limit.seconds * 1000 - at] : [];
      });
      if (waits.length > 0) return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(Math.max(...waits) / 1000)) };
      attempts.push({ emailHash, ipHash, at });
      return { allowed: true };
    },
    async useTicket(ticketId, expiresAt) {
      check();
      return use(ticketId, expiresAt);
    },
    async isTicketUsed(ticketId) {
      check();
      return tickets.has(ticketId);
    },
    async cleanUp() {
      check();
      const before = attempts.length;
      attempts = attempts.filter((a) => a.at >= now() - ATTEMPTS_KEPT_SECONDS * 1000);
      return {
        attempts: before - attempts.length,
        tickets: removeWhere(tickets, (expiresAt) => expiresAt < now()),
        connections: removeWhere(connections, (c) => c.refreshExpiresAt.getTime() < now() - ENDED_CONNECTION_DAYS * 86_400_000),
        users: removeWhere(
          users,
          (user, id) => user.updatedAt < now() - EMPTY_USER_GRACE_SECONDS * 1000 && ![...connections.values()].some((c) => c.userId === id),
        ),
      };
    },
  };

  return {
    store,
    users,
    connections,
    advance: (seconds: number) => {
      offset += seconds * 1000;
    },
    setUnavailable: (value: boolean) => {
      unavailable = value;
    },
  };
}
