import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Database, DatabaseUnavailableError, type Row, type SqlExecutor } from "./database.js";

type Answer = () => Promise<Row[][]>;

const rows: Row[][] = [[{ ok: true }]];
const answers: Answer = async () => rows;
const never: Answer = () => new Promise(() => undefined);
const fails = (error: unknown): Answer => async () => {
  throw error;
};
const after = (ms: number): Answer => () => new Promise((resolve) => setTimeout(() => resolve(rows), ms));
const sqlError = (code: string) => Object.assign(new Error("from Postgres"), { code });

// Answers in the given order; the last answer repeats.
function executor(...script: Answer[]) {
  const signals: AbortSignal[] = [];
  const sql: SqlExecutor = {
    execute(_statements, signal) {
      const answer = script[Math.min(signals.length, script.length - 1)] ?? answers;
      signals.push(signal);
      return answer();
    },
  };
  return { sql, signals };
}

// Runs the query to its end on the fake clock; returns the result and the time it took.
async function settle(work: Promise<unknown>) {
  const start = performance.now();
  let took = 0;
  const result = work.then(
    (value) => ({ value, error: undefined }),
    (error: unknown) => ({ value: undefined, error }),
  ).finally(() => {
    took = performance.now() - start;
  });
  await vi.runAllTimersAsync();
  return { ...(await result), took };
}

describe("Database", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("tries again when the first answer takes too long", async () => {
    const { sql, signals } = executor(never, answers);
    const { value, took } = await settle(new Database(sql).query("SELECT 1"));
    expect(value).toEqual([{ ok: true }]);
    expect(took).toBeGreaterThan(4_000);
    expect(took).toBeLessThan(4_500);
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
  });

  it("waits for a slow answer without a second attempt", async () => {
    const { sql, signals } = executor(after(3_500));
    expect((await settle(new Database(sql).query("SELECT 1"))).value).toEqual([{ ok: true }]);
    expect(signals).toHaveLength(1);
  });

  it.each([
    ["a network error", new TypeError("fetch failed")],
    ["a 5xx", new Error("Server error (HTTP status 503): starting")],
    ["a lost connection", sqlError("08006")],
    ["a starting server", sqlError("57P03")],
    ["a deadlock", sqlError("40P01")],
    ["a serialization failure", sqlError("40001")],
  ])("repeats after %s, at most 3 times", async (_name, error) => {
    const recovering = executor(fails(error), fails(error), answers);
    expect((await settle(new Database(recovering.sql).query("SELECT 1"))).value).toEqual([{ ok: true }]);
    const down = executor(fails(error));
    const { error: thrown } = await settle(new Database(down.sql).query("SELECT 1"));
    expect(thrown).toBeInstanceOf(DatabaseUnavailableError);
    expect((thrown as Error).cause).toBe(error);
    expect(down.signals).toHaveLength(3);
  });

  it.each([
    ["a 402", new Error("Server error (HTTP status 402): limit reached")],
    ["a reached limit as SQL code", sqlError("53000")],
  ])("gives up at once after %s", async (_name, error) => {
    const { sql, signals } = executor(fails(error));
    expect((await settle(new Database(sql).query("SELECT 1"))).error).toBeInstanceOf(DatabaseUnavailableError);
    expect(signals).toHaveLength(1);
  });

  it("passes an SQL error on at once", async () => {
    const error = sqlError("23505");
    const { sql, signals } = executor(fails(error));
    expect((await settle(new Database(sql).query("SELECT 1"))).error).toBe(error);
    expect(signals).toHaveLength(1);
  });

  it("waits 15 seconds in total for all queries of a request", async () => {
    const { sql, signals } = executor(never);
    const db = new Database(sql);
    const first = await settle(db.query("SELECT 1"));
    const second = await settle(db.query("SELECT 2"));
    expect(second.error).toBeInstanceOf(DatabaseUnavailableError);
    expect(first.took).toBeGreaterThan(12_000);
    expect(first.took + second.took).toBeLessThanOrEqual(15_001);
    const before = signals.length;
    const third = await settle(db.query("SELECT 3"));
    expect(third.error).toBeInstanceOf(DatabaseUnavailableError);
    expect(third.took).toBe(0);
    expect(signals).toHaveLength(before);
  });

  it("does not count the time between queries", async () => {
    const db = new Database(executor(after(1_000)).sql);
    await settle(db.query("SELECT 1"));
    await vi.advanceTimersByTimeAsync(40_000);
    expect((await settle(db.query("SELECT 2"))).value).toEqual([{ ok: true }]);
  });
});
