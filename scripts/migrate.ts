// Applies the missing SQL files from migrations/ to the production database. Vercel runs
// this as the build command (vercel.json), so a failure stops the deployment:
//   node scripts/migrate.ts --run
// Node runs this file as it is, so it must not import other .ts files of the project.

import { readFileSync, readdirSync } from "node:fs";
import { Client } from "@neondatabase/serverless";

const MIGRATIONS_DIR = new URL("../migrations/", import.meta.url);
const CONNECT_TIMEOUT_MS = 30_000;
// Any fixed number: whoever holds this lock is the only one applying files.
const LOCK_KEY = 7_265_001;

export interface Migration {
  name: string;
  sql: string;
}

// The part of a Postgres client used here; tests pass one for a local database.
export interface MigrationClient {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
}

// Reads the files in order and refuses a name or number that would make the order unclear.
export function loadMigrations(dir: URL = MIGRATIONS_DIR): Migration[] {
  const names = readdirSync(dir).sort();
  names.forEach((name, i) => {
    const expected = String(i + 1).padStart(4, "0");
    if (!new RegExp(`^${expected}_[a-z0-9_]+\\.sql$`).test(name))
      throw new Error(`migrations/${name}: expected a name like ${expected}_what_it_does.sql`);
  });
  return names.map((name) => ({ name, sql: readFileSync(new URL(name, dir), "utf8") }));
}

async function inTransaction<T>(client: MigrationClient, work: () => Promise<T>): Promise<T> {
  await client.query("BEGIN");
  try {
    // A second build waits here and then finds the file applied. The lock belongs to the
    // transaction, because Neon's pooler does not keep a session between transactions.
    await client.query("SET LOCAL lock_timeout = '60s'");
    await client.query("SELECT pg_advisory_xact_lock($1)", [LOCK_KEY]);
    // Waiting long for a table would also block the running version's queries behind it.
    await client.query("SET LOCAL lock_timeout = '10s'");
    const result = await work();
    await client.query("COMMIT");
    return result;
  } catch (e) {
    // The first error is the interesting one, even if the connection is gone by now.
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  }
}

// Applies what is missing, each file in its own transaction; returns the applied names.
export async function applyMigrations(client: MigrationClient, migrations: Migration[]): Promise<string[]> {
  await inTransaction(client, () =>
    client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"),
  );
  const applied: string[] = [];
  for (const { name, sql } of migrations) {
    const isNew = await inTransaction(client, async () => {
      const { rows } = await client.query("SELECT 1 FROM schema_migrations WHERE name = $1", [name]);
      if (rows.length > 0) return false;
      try {
        await client.query(sql);
      } catch (e) {
        throw new Error(`migrations/${name} failed: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
      }
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
      return true;
    });
    if (isNew) applied.push(name);
  }
  return applied;
}

// Whether this build may change the database. Without VERCEL_ENV nobody knows, and skipping
// quietly could put a version online without its tables.
export function isProductionBuild(env: NodeJS.ProcessEnv): boolean {
  if (!env.VERCEL_ENV)
    throw new Error("VERCEL_ENV is not set. Turn on the system environment variables in the Vercel project settings.");
  return env.VERCEL_ENV === "production";
}

async function main(): Promise<void> {
  if (!isProductionBuild(process.env)) {
    console.log(`Database changes skipped (${process.env.VERCEL_ENV} build)`);
    return;
  }
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("Missing environment variable DATABASE_URL");
  const migrations = loadMigrations();
  const client = new Client({ connectionString, connectionTimeoutMillis: CONNECT_TIMEOUT_MS });
  // A connection lost between two queries is only reported here, and the next query fails anyway.
  client.on("error", (e: Error) => console.error("Database connection lost:", e.message));
  await client.connect();
  try {
    const applied = await applyMigrations(client, migrations);
    console.log(applied.length > 0 ? `Database changes applied: ${applied.join(", ")}` : "No database changes");
  } finally {
    await client.end();
  }
}

// A flag instead of comparing paths: tests import this file, and the build must never skip it by accident.
if (process.argv.includes("--run")) await main();
