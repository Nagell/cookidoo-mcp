import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAccountStore } from "../../test/support/fake-account-store.js";
import { fakeCookidoo, type FakeOptions } from "../../test/support/fake-cookidoo.js";
import { answerNeonFrom, createTestDatabase, testDatabaseUrl, type TestDatabase } from "../../test/support/local-postgres.js";
import { keepEndpoints } from "../cookidoo/auth.js";
import { ConnectionError, ConnectionSession, sealTokens, type SessionDeps } from "./connection-session.js";
import { DatabaseUnavailableError } from "./database.js";
import { neonExecutor } from "./neon.js";
import { postgresStore } from "./postgres-store.js";
import type { AccountStore } from "./store.js";
import { createConnectionKey, decryptTokens } from "./token-encryption.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// A login that was not used yet.
const aLogin = () => ({ ticketId: `login:${randomUUID()}`, expiresAt: new Date(Date.now() + HOUR) });
const LINK = "https://mcp.example.test/account/#t=ticket";

// Every instance gets its own store, as every request does.
function sessionTests(newStore: () => AccountStore) {
  let store: AccountStore;
  beforeEach(() => {
    store = newStore();
  });

  // A connection whose access token ended, unless told otherwise.
  async function linked({ user = `user-${randomUUID()}`, access = "access-old", refresh = "refresh-old", endsIn = -HOUR, refreshEndsIn = 20 * DAY } = {}) {
    const connection = { connection: randomUUID(), key: createConnectionKey() };
    const stored = await sealTokens(connection, { accessToken: access, refreshToken: refresh, expiresAt: Date.now() + endsIn }, Date.now() + refreshEndsIn);
    await store.link({ user: { id: user, email: "me@example.com", site: "de-DE" }, connection: { id: connection.connection, clientName: "Claude", ...stored } }, aLogin());
    return { user, ...connection };
  }
  type Access = Awaited<ReturnType<typeof linked>>;

  async function open(access: Access, deps: Partial<SessionDeps> = {}) {
    const own = deps.store ?? newStore();
    const connection = (await own.useConnection(access.user, access.connection))!;
    return new ConnectionSession({ store: own, newStore: () => own, access, connection, endpoints: keepEndpoints(), accountLink: async () => LINK, startedAt: Date.now(), ...deps });
  }
  const stored = async ({ user, connection, key }: Access) => {
    const row = (await store.getConnection(user, connection))!;
    return { ...(await decryptTokens(key, connection, row.tokens)), end: row.refreshExpiresAt.getTime(), expired: row.expired };
  };
  const failure = (work: Promise<unknown>) => work.then(() => undefined, (e: unknown) => e);

  // Cookidoo with a known old refresh token. Counts as issued, so that it can be replaced.
  function cookidoo(opts: FakeOptions = {}) {
    const fake = fakeCookidoo(opts);
    fake.active.add("refresh-old");
    return fake;
  }

  it("uses a stored token as it is, without any call to Cookidoo", async () => {
    const fake = cookidoo();
    const session = await open(await linked({ endsIn: HOUR }));
    expect(await session.accessToken()).toBe("access-old");
    expect(fake.fetchMock).not.toHaveBeenCalled();
  });

  it("refreshes a token that ends within a minute, saves it and never logs in", async () => {
    const end = Math.floor((Date.now() + 29 * DAY) / 1000);
    const fake = cookidoo({ introspect: () => Response.json({ active: true, exp: end }) });
    const access = await linked({ endsIn: 30_000 });
    const session = await open(access);
    expect(await session.accessToken()).toBe("access-1");
    expect(await session.accessToken()).toBe("access-1");
    expect(await stored(access)).toMatchObject({ accessToken: "access-1", refreshToken: "refresh-1", end: end * 1000, expired: false });
    expect(fake.calls).toMatchObject({ refresh: 1, credentials: 0, introspect: 1 });
    // The lease is free again: a later refresh does not have to wait.
    expect(await (await open(access)).accessToken("access-1")).toBe("access-2");
  });

  it("saves the new tokens before it asks for their end, and lives with no answer", async () => {
    const access = await linked();
    const seen: string[] = [];
    cookidoo();
    const original = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      if (!input.endsWith("/introspect")) return original(input, init);
      seen.push((await stored(access)).refreshToken);
      return new Response("down", { status: 503 });
    });
    await (await open(access)).accessToken();
    expect(seen).toEqual(["refresh-1"]);
    expect(Math.abs((await stored(access)).end - (Date.now() + 30 * DAY))).toBeLessThan(5_000);
  });

  it("keeps the refresh token when Cookidoo sends no new one", async () => {
    cookidoo({ rotateRefresh: false });
    const access = await linked();
    await (await open(access)).accessToken();
    expect(await stored(access)).toMatchObject({ accessToken: "access-1", refreshToken: "refresh-old" });
  });

  it("refreshes once for calls at the same time in one request", async () => {
    const fake = cookidoo({ strictRefresh: true });
    const session = await open(await linked({ endsIn: HOUR }));
    expect(await Promise.all([1, 2, 3].map(() => session.accessToken("access-old")))).toEqual(["access-1", "access-1", "access-1"]);
    // Refused with the same old token a moment later.
    expect(await session.accessToken("access-old")).toBe("access-1");
    expect(fake.calls.refresh).toBe(1);
  });

  it("refreshes once over several instances, and the others use the result", async () => {
    const fake = cookidoo({ strictRefresh: true });
    const access = await linked();
    const sessions = await Promise.all([1, 2, 3, 4].map(() => open(access)));
    expect(await Promise.all(sessions.map((s) => s.accessToken()))).toEqual(Array(4).fill("access-1"));
    expect(fake.calls.refresh).toBe(1);
    expect([...fake.active]).toEqual(["refresh-1"]);
  });

  it("never mixes two users on one instance", async () => {
    cookidoo();
    const endpoints = keepEndpoints();
    const anna = await linked({ access: "access-anna", endsIn: HOUR });
    const ben = await linked({ access: "access-ben", refresh: "refresh-ben" });
    const [a, b] = [await open(anna, { endpoints }), await open(ben, { endpoints })];
    expect(await Promise.all([a.accessToken(), b.accessToken(), a.accessToken()])).toEqual(["access-anna", "access-1", "access-anna"]);
    expect(await stored(anna)).toMatchObject({ accessToken: "access-anna", refreshToken: "refresh-old" });
    // Anna's key with Ben's row, as if a query had gone wrong.
    const row = (await store.getConnection(ben.user, ben.connection))!;
    expect(await failure((await open(anna, { connection: row })).accessToken())).toBeInstanceOf(ConnectionError);
  });

  it("keeps the tokens when Cookidoo fails or blocks, and names the stage", async () => {
    const access = await linked();
    for (const refreshStatus of [500, 503, 429, 403]) {
      cookidoo({ refreshStatus });
      expect(await failure((await open(access)).accessToken())).toMatchObject({ name: "CookidooError", stage: "refresh", status: refreshStatus });
    }
    vi.stubGlobal("fetch", async () => {
      throw new DOMException("timeout", "TimeoutError");
    });
    expect(await failure((await open(access)).accessToken())).toMatchObject({ name: "CookidooError", stage: "discovery" });
    expect(await stored(access)).toMatchObject({ refreshToken: "refresh-old", expired: false });
    cookidoo();
    expect(await (await open(access)).accessToken()).toBe("access-1");
  });

  it("asks for a new login after a refusal, without trying one itself", async () => {
    const fake = cookidoo({ refreshOk: false });
    const access = await linked();
    const error = await failure((await open(access)).accessToken());
    expect(error).toBeInstanceOf(ConnectionError);
    expect(String(error)).toContain(LINK);
    expect(await stored(access)).toMatchObject({ refreshToken: "refresh-old", expired: true });
    expect(fake.calls).toMatchObject({ refresh: 1, credentials: 0 });
    // The next call knows already.
    expect(String(await failure((await open(access)).accessToken()))).toContain(LINK);
    expect(fake.calls.refresh).toBe(1);
  });

  it("keeps the login when something in between answers 400 with a page", async () => {
    const opts: FakeOptions = { refreshStatus: 400, refreshBody: "<html>Checking your browser</html>" };
    cookidoo(opts);
    const access = await linked();
    expect(await failure((await open(access)).accessToken())).toMatchObject({ name: "CookidooError", stage: "refresh" });
    expect(await stored(access)).toMatchObject({ refreshToken: "refresh-old", expired: false });
    opts.refreshStatus = undefined;
    expect(await (await open(access)).accessToken()).toBe("access-2");
  });

  it("uses newer tokens that were saved while Cookidoo refused the old ones", async () => {
    const access = await linked();
    cookidoo({ refreshOk: false });
    const original = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      if (input.endsWith("/token")) {
        const newer = await sealTokens(access, { accessToken: "access-newer", refreshToken: "refresh-newer", expiresAt: Date.now() + HOUR }, Date.now() + 30 * DAY);
        await store.renewConnection(access.user, access.connection, "me@example.com", newer, aLogin());
      }
      return original(input, init);
    });
    expect(await (await open(access)).accessToken()).toBe("access-newer");
    expect(await stored(access)).toMatchObject({ refreshToken: "refresh-newer", expired: false });
  });

  // Runs `work` at the moment the request reaches Cookidoo.
  function during(endpoint: string, work: () => Promise<unknown>) {
    const fake = cookidoo({ strictRefresh: true });
    const original = globalThis.fetch;
    let done = false;
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      const answer = await original(input, init);
      if (input.endsWith(endpoint) && !done) {
        done = true;
        await work();
      }
      return answer;
    });
    return fake;
  }

  it("leaves no token behind when the connection is deleted during a refresh", async () => {
    for (const endpoint of ["/token", "/introspect"]) {
      const access = await linked();
      const fake = during(endpoint, () => store.disconnect(access.user, access.connection));
      const error = await failure((await open(access)).accessToken());
      expect(error, endpoint).toBeInstanceOf(ConnectionError);
      expect(String(error)).toMatch(/removed/);
      expect([...fake.active], endpoint).toEqual([]);
      expect(await store.getConnection(access.user, access.connection)).toBeNull();
    }
  });

  it("does not overwrite a new login that was saved during a refresh", async () => {
    const access = await linked();
    const newer = await sealTokens(access, { accessToken: "access-newer", refreshToken: "refresh-newer", expiresAt: Date.now() + HOUR }, Date.now() + 30 * DAY);
    const fake = during("/token", () => store.renewConnection(access.user, access.connection, "me@example.com", newer, aLogin()));
    expect(String(await failure((await open(access)).accessToken()))).toMatch(/Try again/);
    expect(await stored(access)).toMatchObject({ refreshToken: "refresh-newer" });
    expect([...fake.active]).toEqual([]);
  });

  it("does not refresh when the function could end before the tokens are saved", async () => {
    const fake = cookidoo();
    const access = await linked();
    expect(String(await failure((await open(access, { startedAt: Date.now() - 36_000 })).accessToken()))).toMatch(/Try again/);
    expect(fake.calls.refresh).toBe(0);
    expect(await (await open(access, { startedAt: Date.now() - 34_000 })).accessToken()).toBe("access-1");
  });

  it("refreshes nothing when the lease cannot be taken because the database is away", async () => {
    const fake = cookidoo();
    const own = { ...store, takeLease: async () => Promise.reject(new DatabaseUnavailableError()) };
    expect(await failure((await open(await linked(), { store: own })).accessToken())).toBeInstanceOf(DatabaseUnavailableError);
    expect(fake.calls.refresh).toBe(0);
  });

  it("saves new tokens even if the request has no time left for the database", async () => {
    const fake = cookidoo();
    const access = await linked();
    const usedUp: AccountStore = { ...store, saveTokens: async () => Promise.reject(new DatabaseUnavailableError()) };
    expect(await (await open(access, { store: usedUp, newStore })).accessToken()).toBe("access-1");
    expect([fake.calls.refresh, (await stored(access)).refreshToken]).toEqual([1, "refresh-1"]);
  });

  it("does not revoke tokens of which nobody knows whether they were saved", async () => {
    const fake = cookidoo();
    const access = await linked();
    // Saved, but every answer was lost.
    const own: AccountStore = { ...store, saveTokens: async (...args) => store.saveTokens(...args).then(() => Promise.reject(new DatabaseUnavailableError())) };
    expect(await failure((await open(access, { store: own })).accessToken())).toBeInstanceOf(DatabaseUnavailableError);
    expect(fake.calls.revoke).toBe(0);
    expect(await (await open(access)).accessToken()).toBe("access-1");
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("session of a connection (in memory)", () => {
  let db = fakeAccountStore();
  beforeEach(() => {
    db = fakeAccountStore();
  });
  sessionTests(() => db.store);

  // Needs a clock that jumps, so only in memory.
  async function slowRefresh(seconds: number) {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    // The encryption takes real time, longer on a busy machine. The clock stands still meanwhile,
    // and it moves until something has happened, not for a fixed time.
    let encrypting = 0;
    for (const name of ["importKey", "encrypt", "decrypt"] as const) {
      const real = crypto.subtle[name].bind(crypto.subtle) as (...args: unknown[]) => Promise<never>;
      vi.spyOn(crypto.subtle, name).mockImplementation((...args: unknown[]) => {
        encrypting++;
        return real(...args).finally(() => encrypting--);
      });
    }
    const passUntil = async (done: () => boolean) => {
      while (!done()) {
        await new Promise((resume) => setImmediate(resume));
        if (encrypting === 0) await vi.advanceTimersByTimeAsync(100);
      }
    };
    const access = { user: "anna", connection: randomUUID(), key: createConnectionKey() };
    const tokens = await sealTokens(access, { accessToken: "access-old", refreshToken: "refresh-old", expiresAt: 0 }, Date.now() + DAY);
    await db.store.link({ user: { id: "anna", email: "a@example.com", site: "de-DE" }, connection: { id: access.connection, clientName: "Claude", ...tokens } }, aLogin());
    const fake = fakeCookidoo();
    const original = globalThis.fetch;
    let refreshing = false;
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      if (input.endsWith("/token")) {
        refreshing = true;
        await new Promise((done) => setTimeout(done, seconds * 1000));
      }
      return original(input, init);
    });
    const open = async () => {
      const connection = (await db.store.useConnection("anna", access.connection))!;
      return new ConnectionSession({ store: db.store, newStore: () => db.store, access, connection, endpoints: keepEndpoints(), accountLink: async () => LINK, startedAt: Date.now() });
    };
    const settle = (session: ConnectionSession) => session.accessToken().catch((e: unknown) => String(e));
    const first = settle(await open());
    await passUntil(() => refreshing);
    const both = Promise.all([first, settle(await open())]);
    let settled = false;
    void both.then(() => (settled = true));
    await passUntil(() => settled);
    return { fake, results: await both };
  }

  it("waits for a slow refresh of another instance and uses its result", async () => {
    const { fake, results } = await slowRefresh(9);
    expect(results).toEqual(["access-1", "access-1"]);
    expect(fake.calls.refresh).toBe(1);
  });

  it("gives up waiting after 20 seconds, while the slow refresh keeps its lease", async () => {
    const { fake, results } = await slowRefresh(45);
    expect(results).toEqual(["access-1", expect.stringMatching(/Try again/)]);
    expect(fake.calls.refresh).toBe(1);
  });
});

describe.skipIf(!testDatabaseUrl)("session of a connection (Postgres)", () => {
  let database: TestDatabase;
  beforeAll(async () => {
    database = await createTestDatabase();
    answerNeonFrom(database.pool);
  });
  afterAll(() => database?.drop());
  sessionTests(() => postgresStore(neonExecutor(database.url)));
});
