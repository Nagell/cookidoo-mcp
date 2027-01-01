import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fakeAccountStore } from "../../test/support/fake-account-store.js";
import { answerNeonFrom, createTestDatabase, testDatabaseUrl, type TestDatabase } from "../../test/support/local-postgres.js";
import { Database, type SqlExecutor } from "./database.js";
import { neonExecutor } from "./neon.js";
import { postgresStore } from "./postgres-store.js";
import { LEASE_SECONDS, type AccountStore } from "./store.js";

const DAY = 86_400;
const MINUTE = 60;

// `advance` lets time pass: the fake moves its clock, Postgres gets older rows.
interface Harness {
  store: AccountStore;
  advance(seconds: number): Promise<void>;
}

const inDays = (days: number) => new Date(Date.now() + days * DAY * 1000);

// A login that was not used yet.
const aLogin = (ticketId = `login:${randomUUID()}`) => ({ ticketId, expiresAt: inDays(1) });

function newLink(userId: string, overrides: { site?: string; email?: string; id?: string; expires?: Date } = {}) {
  return {
    user: { id: userId, email: overrides.email ?? `${userId}@example.com`, site: overrides.site ?? "de-DE" },
    connection: {
      id: overrides.id ?? randomUUID(),
      clientName: "Claude",
      tokens: "encrypted-1",
      refreshExpiresAt: overrides.expires ?? inDays(30),
    },
  };
}

function storeTests(setup: () => Harness) {
  let store: AccountStore;
  let advance: Harness["advance"];
  beforeEach(() => {
    ({ store, advance } = setup());
  });

  async function linked(userId: string, overrides: Parameters<typeof newLink>[1] = {}): Promise<string> {
    const link = newLink(userId, overrides);
    await store.link(link, aLogin());
    return link.connection.id;
  }

  describe("users and connections", () => {
    it("links a new user", async () => {
      const link = newLink("anna");
      expect(await store.link(link, aLogin())).toEqual(link.user);
      const connection = await store.getConnection("anna", link.connection.id);
      expect(connection).toMatchObject({ ...link.connection, userId: "anna", site: "de-DE", expired: false, lastUsedAt: null });
      expect(Math.abs((connection?.createdAt.getTime() ?? 0) - Date.now())).toBeLessThan(5_000);
    });

    it("keeps the site and the other connections of a returning user and updates the email", async () => {
      const first = await linked("anna", { site: "de-AT" });
      const second = newLink("anna", { site: "en-GB", email: "new@example.com" });
      expect(await store.link(second, aLogin())).toEqual({ id: "anna", email: "new@example.com", site: "de-AT" });
      const account = await store.getAccount("anna");
      expect(account).toMatchObject({ email: "new@example.com", site: "de-AT" });
      expect(account?.connections.map((c) => c.id).sort()).toEqual([first, second.connection.id].sort());
    });

    it("links once when the same link is saved twice", async () => {
      const link = newLink("anna");
      await store.link(link, aLogin());
      await store.link(link, aLogin());
      expect((await store.getAccount("anna"))?.connections).toHaveLength(1);
    });

    it("does not hand over the encrypted tokens with the account", async () => {
      await linked("anna");
      expect(JSON.stringify(await store.getAccount("anna"))).not.toContain("encrypted-1");
    });

    it("knows nothing about a stranger", async () => {
      expect(await store.getAccount("nobody")).toBeNull();
      expect(await store.updateEmail("nobody", "x@example.com", aLogin())).toBe("unknown");
      expect(await store.setSite("nobody", "de-AT")).toBe(false);
      await store.deleteUser("nobody");
    });

    it("changes the site for every connection", async () => {
      const a = await linked("anna");
      const b = await linked("anna");
      expect(await store.setSite("anna", "de-CH")).toBe(true);
      expect((await store.getConnection("anna", a))?.site).toBe("de-CH");
      expect((await store.useConnection("anna", b))?.site).toBe("de-CH");
    });

    it("notes when a connection was used", async () => {
      const id = await linked("anna");
      await store.getConnection("anna", id);
      expect((await store.getConnection("anna", id))?.lastUsedAt).toBeNull();
      expect(await store.useConnection("anna", id)).toMatchObject({ id, tokens: "encrypted-1" });
      const used = (await store.getConnection("anna", id))?.lastUsedAt;
      expect(Math.abs((used?.getTime() ?? 0) - Date.now())).toBeLessThan(5_000);
    });

    it("treats somebody else's connection like a missing one", async () => {
      const id = await linked("anna");
      await linked("ben");
      const tokens = { tokens: "stolen", refreshExpiresAt: inDays(1) };
      await store.takeLease("anna", id, "owner");
      for (const [user, connection] of [["ben", id], ["anna", "missing"]] as const) {
        expect(await store.getConnection(user, connection)).toBeNull();
        expect(await store.useConnection(user, connection)).toBeNull();
        expect(await store.disconnect(user, connection)).toBe(false);
        expect(await store.renewConnection(user, connection, "x@example.com", tokens, aLogin())).toBe(false);
        expect(await store.takeLease(user, connection, "owner")).toEqual({ status: "gone" });
        expect(await store.saveTokens(user, connection, "owner", tokens)).toBe(false);
        expect(await store.markExpired(user, connection, "owner")).toBe(false);
        await store.releaseLease(user, connection, "owner");
      }
      expect(await store.getConnection("anna", id)).toMatchObject({ tokens: "encrypted-1", expired: false, lastUsedAt: null });
      expect(await store.takeLease("anna", id, "other")).toEqual({ status: "busy" });
      expect((await store.getAccount("ben"))?.email).toBe("ben@example.com");
      expect((await store.getAccount("anna"))?.email).toBe("anna@example.com");
    });

    it("disconnects one connection and keeps the rest", async () => {
      const a = await linked("anna");
      const b = await linked("anna");
      expect(await store.disconnect("anna", a)).toBe(true);
      expect(await store.disconnect("anna", a)).toBe(false);
      expect((await store.getAccount("anna"))?.connections.map((c) => c.id)).toEqual([b]);
    });

    it("deletes a user with all connections and nobody else", async () => {
      const id = await linked("anna");
      await linked("anna");
      const other = await linked("ben");
      await store.deleteUser("anna");
      expect(await store.getAccount("anna")).toBeNull();
      expect(await store.getConnection("anna", id)).toBeNull();
      expect(await store.getConnection("ben", other)).not.toBeNull();
    });
  });

  describe("lease", () => {
    const fresh = { tokens: "encrypted-2", refreshExpiresAt: new Date(Date.now() + 30 * DAY * 1000) };

    it("goes to one owner at a time", async () => {
      const id = await linked("anna");
      const leases = await Promise.all(Array.from({ length: 8 }, (_, i) => store.takeLease("anna", id, `owner-${i}`)));
      expect(leases.filter((l) => l.status === "taken")).toHaveLength(1);
      expect(leases.filter((l) => l.status === "busy")).toHaveLength(7);
    });

    it("can be taken again by its owner, and by others after the release", async () => {
      const id = await linked("anna");
      expect((await store.takeLease("anna", id, "a")).status).toBe("taken");
      expect((await store.takeLease("anna", id, "a")).status).toBe("taken");
      await store.releaseLease("anna", id, "b");
      expect((await store.takeLease("anna", id, "b")).status).toBe("busy");
      await store.releaseLease("anna", id, "a");
      expect((await store.takeLease("anna", id, "b")).status).toBe("taken");
    });

    it("lasts as long as a function can run", async () => {
      const id = await linked("anna");
      await store.takeLease("anna", id, "a");
      await advance(LEASE_SECONDS - 5);
      expect((await store.takeLease("anna", id, "b")).status).toBe("busy");
      await advance(6);
      expect((await store.takeLease("anna", id, "b")).status).toBe("taken");
      expect(await store.saveTokens("anna", id, "a", fresh)).toBe(false);
    });

    it("saves as the owner, also twice, and shows the next owner the new tokens", async () => {
      const id = await linked("anna");
      await store.takeLease("anna", id, "a");
      expect(await store.saveTokens("anna", id, "b", fresh)).toBe(false);
      expect(await store.saveTokens("anna", id, "a", fresh)).toBe(true);
      expect(await store.saveTokens("anna", id, "a", fresh)).toBe(true);
      await store.releaseLease("anna", id, "a");
      expect(await store.takeLease("anna", id, "b")).toMatchObject({ status: "taken", connection: { id, ...fresh } });
    });

    it("does not save for a connection deleted in the meantime", async () => {
      const id = await linked("anna");
      await store.takeLease("anna", id, "a");
      await store.disconnect("anna", id);
      expect(await store.saveTokens("anna", id, "a", fresh)).toBe(false);
    });

    it("marks a connection as expired only as the owner", async () => {
      const id = await linked("anna");
      expect(await store.markExpired("anna", id, "a")).toBe(false);
      await store.takeLease("anna", id, "a");
      expect(await store.markExpired("anna", id, "a")).toBe(true);
      expect((await store.getConnection("anna", id))?.expired).toBe(true);
      expect((await store.getAccount("anna"))?.connections[0]?.expired).toBe(true);
    });

    it("renews an expired connection and ends a refresh that is still running", async () => {
      const id = await linked("anna", { expires: inDays(-1) });
      expect((await store.getConnection("anna", id))?.expired).toBe(true);
      await store.takeLease("anna", id, "a");
      expect(await store.renewConnection("anna", id, "new@example.com", fresh, aLogin())).toBe(true);
      expect(await store.saveTokens("anna", id, "a", { tokens: "old login", refreshExpiresAt: inDays(1) })).toBe(false);
      expect(await store.getConnection("anna", id)).toMatchObject({ ...fresh, expired: false });
      expect((await store.getAccount("anna"))?.email).toBe("new@example.com");
    });
  });

  describe("login limits", () => {
    const attempt = (email: string, ip: string) => store.recordAttempt({ emailHash: email, ipHash: ip });

    it("allows 5 per email in 15 minutes", async () => {
      for (let i = 0; i < 5; i++) expect(await attempt("anna", `ip-${i}`)).toEqual({ allowed: true });
      const refused = await attempt("anna", "ip-9");
      expect(refused.allowed).toBe(false);
      expect(refused).toHaveProperty("retryAfterSeconds", expect.closeTo(15 * MINUTE, -1));
      expect(await attempt("ben", "ip-9")).toEqual({ allowed: true });
      await advance(10 * MINUTE);
      // Refused attempts do not make the wait longer.
      expect(await attempt("anna", "ip-9")).toHaveProperty("retryAfterSeconds", expect.closeTo(5 * MINUTE, -1));
      await advance(5 * MINUTE + 1);
      expect(await attempt("anna", "ip-9")).toEqual({ allowed: true });
    });

    it("allows 10 per address in 15 minutes", async () => {
      for (let i = 0; i < 10; i++) expect(await attempt(`email-${i}`, "ip")).toEqual({ allowed: true });
      expect((await attempt("email-10", "ip")).allowed).toBe(false);
    });

    it("allows 100 per hour for the whole server", async () => {
      for (let i = 0; i < 100; i++) expect(await attempt(`email-${i}`, `ip-${i}`)).toEqual({ allowed: true });
      const refused = await attempt("email-100", "ip-100");
      expect(refused).toHaveProperty("retryAfterSeconds", expect.closeTo(60 * MINUTE, -2));
      await advance(16 * MINUTE);
      expect((await attempt("email-100", "ip-100")).allowed).toBe(false);
      await advance(45 * MINUTE);
      expect(await attempt("email-100", "ip-100")).toEqual({ allowed: true });
    });

    it("holds when many requests arrive at once", async () => {
      const results = await Promise.all(Array.from({ length: 15 }, (_, i) => attempt("anna", `ip-${i}`)));
      expect(results.filter((r) => r.allowed)).toHaveLength(5);
    });

    it("keeps the count when the account is deleted", async () => {
      await linked("anna");
      for (let i = 0; i < 5; i++) await attempt("anna", `ip-${i}`);
      await store.deleteUser("anna");
      expect((await attempt("anna", "ip-9")).allowed).toBe(false);
    });
  });

  describe("tickets", () => {
    it("work once, also when two requests arrive at once", async () => {
      const results = await Promise.all(Array.from({ length: 8 }, () => store.useTicket("t1", inDays(1))));
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await store.useTicket("t1", inDays(1))).toBe(false);
      expect(await store.isTicketUsed("t1")).toBe(true);
      // Looking does not use it up.
      expect(await store.isTicketUsed("t2")).toBe(false);
      expect(await store.useTicket("t2", inDays(1))).toBe(true);
    });
  });

  describe("a login", () => {
    const fresh = { tokens: "encrypted-2", refreshExpiresAt: inDays(30) };

    it("saves one connection, also when it arrives several times at once", async () => {
      const results = await Promise.all(Array.from({ length: 8 }, () => store.link(newLink("anna"), aLogin("login:1"))));
      expect(results.filter(Boolean)).toHaveLength(1);
      expect((await store.getAccount("anna"))?.connections).toHaveLength(1);
      expect(await store.isTicketUsed("login:1")).toBe(true);
    });

    it("changes nothing when it was used before, whatever it was for", async () => {
      const id = await linked("anna");
      await store.useTicket("login:1", inDays(1));
      const used = aLogin("login:1");
      expect(await store.link(newLink("anna", { email: "x@example.com" }), used)).toBeNull();
      expect(await store.link(newLink("ben"), used)).toBeNull();
      expect(await store.renewConnection("anna", id, "x@example.com", fresh, used)).toBe(false);
      expect(await store.updateEmail("anna", "x@example.com", used)).toBe("used");
      expect(await store.getAccount("anna")).toMatchObject({ email: "anna@example.com", connections: [{ id }] });
      expect(await store.getConnection("anna", id)).toMatchObject({ tokens: "encrypted-1" });
      expect(await store.getAccount("ben")).toBeNull();
    });
  });

  describe("cleanup", () => {
    it("removes only what is out of date", async () => {
      await linked("gone", { expires: inDays(1) });
      const kept = await linked("anna", { expires: inDays(3) });
      const disconnected = await linked("ben");
      await store.disconnect("ben", disconnected);
      await store.recordAttempt({ emailHash: "e", ipHash: "i" });
      await store.useTicket("old", inDays(1));
      expect(await store.cleanUp()).toEqual({ attempts: 0, tickets: 0, connections: 0, users: 0 });

      await advance(32 * DAY);
      await store.recordAttempt({ emailHash: "e", ipHash: "i" });
      await store.useTicket("new", inDays(40));
      await store.link(newLink("carl", { expires: inDays(60) }), { ticketId: "carl", expiresAt: inDays(40) });
      expect(await store.cleanUp()).toEqual({ attempts: 1, tickets: 4, connections: 1, users: 2 });
      expect(await store.getAccount("gone")).toBeNull();
      expect(await store.getAccount("ben")).toBeNull();
      expect(await store.getConnection("anna", kept)).toMatchObject({ expired: true });
      expect(await store.getAccount("carl")).not.toBeNull();
      expect(await store.useTicket("new", inDays(40))).toBe(false);
    });

    it("leaves a user alone who has just logged in", async () => {
      const id = await linked("anna");
      await store.disconnect("anna", id);
      await advance(2 * DAY);
      expect(await store.updateEmail("anna", "new@example.com", aLogin())).toBe("updated");
      expect((await store.cleanUp()).users).toBe(0);
    });
  });
}

describe("in memory", () => {
  storeTests(() => {
    const { store, advance } = fakeAccountStore();
    return { store, advance: async (seconds) => advance(seconds) };
  });
});

describe.skipIf(!testDatabaseUrl)("in Postgres", () => {
  let db: TestDatabase;
  let executor: SqlExecutor;
  beforeAll(async () => {
    db = await createTestDatabase();
    answerNeonFrom(db.pool);
    executor = neonExecutor("postgresql://user:password@test.invalid/db");
  }, 30_000);
  afterAll(() => db?.drop());
  beforeEach(async () => {
    await db.pool.query("TRUNCATE users, connections, login_attempts, used_tickets");
  });

  storeTests(() => ({
    store: postgresStore(executor),
    async advance(seconds) {
      const back = `- make_interval(secs => ${seconds})`;
      await db.pool.query(`
        UPDATE users SET created_at = created_at ${back}, updated_at = updated_at ${back};
        UPDATE connections SET created_at = created_at ${back}, last_used_at = last_used_at ${back},
          refresh_expires_at = refresh_expires_at ${back}, lease_until = lease_until ${back};
        UPDATE login_attempts SET at = at ${back};
        UPDATE used_tickets SET expires_at = expires_at ${back};
      `);
    },
  }));

  // Every statement reaches Postgres, but the first answer is lost each time.
  function losesFirstAnswer(): SqlExecutor {
    let calls = 0;
    return {
      async execute(statements, signal) {
        const result = await executor.execute(statements, signal);
        if (calls++ % 2 === 0) throw new TypeError("fetch failed");
        return result;
      },
    };
  }

  it("gives the same result when the answer to a write is lost", async () => {
    const store = postgresStore(losesFirstAnswer());
    const link = newLink("anna");
    const id = link.connection.id;
    const fresh = { tokens: "encrypted-2", refreshExpiresAt: inDays(30) };
    expect(await store.link(link, aLogin())).toEqual(link.user);
    expect((await store.getAccount("anna"))?.connections).toHaveLength(1);
    expect(await store.setSite("anna", "de-AT")).toBe(true);
    expect((await store.takeLease("anna", id, "a")).status).toBe("taken");
    expect(await store.saveTokens("anna", id, "a", fresh)).toBe(true);
    expect(await store.markExpired("anna", id, "a")).toBe(true);
    await store.releaseLease("anna", id, "a");
    expect(await store.renewConnection("anna", id, "new@example.com", fresh, aLogin())).toBe(true);
    expect(await store.updateEmail("anna", "new@example.com", aLogin())).toBe("updated");
    expect(await store.useTicket("t1", inDays(1))).toBe(true);
    expect(await store.recordAttempt({ emailHash: "e", ipHash: "i" })).toEqual({ allowed: true });
    expect((await db.pool.query("SELECT 1 FROM login_attempts")).rows).toHaveLength(1);
    expect(await store.disconnect("anna", id)).toBe(true);
    await store.deleteUser("anna");
    expect(await store.getAccount("anna")).toBeNull();
  }, 20_000);

  it("does not mark a login as used when it cannot be saved", async () => {
    const store = postgresStore(executor);
    const link = newLink("anna");
    // Postgres refuses this character.
    const broken = { ...link, connection: { ...link.connection, clientName: "a\u0000" } };
    await expect(store.link(broken, aLogin("login:1"))).rejects.toMatchObject({ code: "22021" });
    expect(await store.isTicketUsed("login:1")).toBe(false);
    expect(await store.link(link, aLogin("login:1"))).toEqual(link.user);
  });

  it("does not delete a user who logs in while the cleanup runs", async () => {
    const store = postgresStore(executor);
    const first = newLink("anna");
    await store.link(first, aLogin());
    await store.disconnect("anna", first.connection.id);
    await db.pool.query("UPDATE users SET updated_at = now() - interval '2 days'");
    const login = await db.pool.connect();
    await login.query("BEGIN");
    await login.query("UPDATE users SET updated_at = now() WHERE id = 'anna'");
    await login.query("INSERT INTO connections (id, user_id, client_name, tokens, refresh_expires_at) VALUES ('c', 'anna', 'Claude', 'x', now() + interval '1 day')");
    const cleanup = store.cleanUp();
    await new Promise((resolve) => setTimeout(resolve, 300));
    await login.query("COMMIT");
    login.release();
    expect((await cleanup).users).toBe(0);
    expect(await store.getConnection("anna", "c")).not.toBeNull();
  });

  it("repeats the transaction that Postgres ended because of a deadlock", async () => {
    await postgresStore(executor).link(newLink("anna"), aLogin());
    await postgresStore(executor).link(newLink("ben"), aLogin());
    const change = (id: string) => ({ text: "UPDATE users SET site = site || '+' WHERE id = $1", params: [id] });
    const pause = { text: "SELECT pg_sleep(0.3)" };
    await Promise.all([
      new Database(executor).transaction([change("anna"), pause, change("ben")]),
      new Database(executor).transaction([change("ben"), pause, change("anna")]),
    ]);
    // The ended one left nothing behind, so each change counts once.
    expect((await db.pool.query("SELECT site FROM users")).rows).toEqual([{ site: "de-DE++" }, { site: "de-DE++" }]);
  }, 20_000);

  it("passes an SQL error on without repeating it", async () => {
    let calls = 0;
    const counting: SqlExecutor = {
      execute(statements, signal) {
        calls++;
        return executor.execute(statements, signal);
      },
    };
    await expect(new Database(counting).query("SELECT * FROM missing_table")).rejects.toMatchObject({ code: "42P01" });
    expect(calls).toBe(1);
  });
});
