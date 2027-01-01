import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyMigrations, isProductionBuild, loadMigrations } from "../scripts/migrate.js";
import { createTestDatabase, testDatabaseUrl, type TestDatabase } from "./support/local-postgres.js";

describe("loadMigrations", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "migrations-"));
  });
  afterEach(() => rmSync(dir, { recursive: true }));

  const load = (...names: string[]) => {
    for (const name of names) writeFileSync(join(dir, name), "SELECT 1");
    return loadMigrations(pathToFileURL(`${dir}/`)).map((m) => m.name);
  };

  it("reads the files in the repository", () => {
    expect(loadMigrations()[0]?.name).toBe("0001_accounts.sql");
  });

  it("returns them in order", () => {
    expect(load("0002_b.sql", "0001_a.sql")).toEqual(["0001_a.sql", "0002_b.sql"]);
  });

  it.each([
    ["the same number twice", ["0001_a.sql", "0001_b.sql"]],
    ["a gap", ["0001_a.sql", "0003_c.sql"]],
    ["another kind of file", ["0001_a.sql", "notes.txt"]],
  ])("refuses %s", (_name, names) => {
    expect(() => load(...names)).toThrow("expected a name like 0002_");
  });
});

describe("isProductionBuild", () => {
  it("is true in production only, and an unknown environment is an error", () => {
    expect(isProductionBuild({ VERCEL_ENV: "production" })).toBe(true);
    expect(isProductionBuild({ VERCEL_ENV: "preview" })).toBe(false);
    expect(() => isProductionBuild({})).toThrow("VERCEL_ENV");
  });
});

describe.skipIf(!testDatabaseUrl)("applyMigrations", () => {
  let db: TestDatabase;
  beforeEach(async () => {
    db = await createTestDatabase({ migrate: false });
  });
  afterEach(() => db.drop());

  async function apply(migrations = loadMigrations()) {
    const client = await db.pool.connect();
    try {
      return await applyMigrations(client, migrations);
    } finally {
      client.release();
    }
  }
  const tables = async () =>
    (await db.pool.query<{ name: string }>("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1")).rows.map((r) => r.name);

  it("applies every file to an empty database, and nothing the second time", async () => {
    expect(await apply()).toEqual(loadMigrations().map((m) => m.name));
    expect(await tables()).toEqual(["connections", "login_attempts", "schema_migrations", "used_tickets", "users"]);
    expect(await apply()).toEqual([]);
  });

  it("applies a file once when several builds run at the same time", async () => {
    // Without the lock, each build would insert its own row.
    const slow = [
      { name: "0001_a.sql", sql: "CREATE TABLE runs (n int); SELECT pg_sleep(0.2)" },
      { name: "0002_b.sql", sql: "INSERT INTO runs VALUES (1); SELECT pg_sleep(0.2)" },
    ];
    const results = await Promise.all([apply(slow), apply(slow), apply(slow)]);
    expect(results.flat().sort()).toEqual(["0001_a.sql", "0002_b.sql"]);
    expect((await db.pool.query("SELECT * FROM runs")).rows).toHaveLength(1);
  });

  it("undoes a failing file completely and keeps the ones before it", async () => {
    const broken = [
      { name: "0001_a.sql", sql: "CREATE TABLE a (n int)" },
      { name: "0002_b.sql", sql: "CREATE TABLE b (n int); INSERT INTO missing VALUES (1)" },
      { name: "0003_c.sql", sql: "CREATE TABLE c (n int)" },
    ];
    await expect(apply(broken)).rejects.toThrow('migrations/0002_b.sql failed: relation "missing" does not exist');
    expect(await tables()).toEqual(["a", "schema_migrations"]);
    const fixed = broken.map((m) => (m.name === "0002_b.sql" ? { ...m, sql: "CREATE TABLE b (n int)" } : m));
    expect(await apply(fixed)).toEqual(["0002_b.sql", "0003_c.sql"]);
  });
});
