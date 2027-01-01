// An empty database on a plain Postgres for one test file, with all migrations applied.
// Set TEST_DATABASE_URL to a server where the user may create databases, for example
// postgres://postgres@localhost:5432/postgres. Never point it at a real database.

import { randomUUID } from "node:crypto";
import { neonConfig } from "@neondatabase/serverless";
import pg from "pg";
import { applyMigrations, loadMigrations } from "../../scripts/migrate.js";

export const testDatabaseUrl = process.env.TEST_DATABASE_URL;
// Locally these tests are optional; in CI a missing database must not pass unnoticed.
if (!testDatabaseUrl && process.env.CI) throw new Error("TEST_DATABASE_URL is missing in CI");

export interface TestDatabase {
  url: string;
  pool: pg.Pool;
  drop(): Promise<void>;
}

export async function createTestDatabase(opts: { migrate?: boolean } = {}): Promise<TestDatabase> {
  if (!testDatabaseUrl) throw new Error("TEST_DATABASE_URL is missing");
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  const admin = async (sql: string) => {
    const client = new pg.Client({ connectionString: testDatabaseUrl });
    await client.connect();
    await client.query(sql).finally(() => client.end());
  };
  await admin(`CREATE DATABASE ${name}`);
  const url = new URL(testDatabaseUrl);
  url.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: url.toString(), max: 20 });
  // DROP ... FORCE may close idle connections before the pool does.
  pool.on("error", () => undefined);
  if (opts.migrate !== false) {
    const client = await pool.connect();
    await applyMigrations(client, loadMigrations()).finally(() => client.release());
  }
  return {
    url: url.toString(),
    pool,
    async drop() {
      await pool.end();
      await admin(`DROP DATABASE ${name} WITH (FORCE)`);
    },
  };
}

interface WireQuery {
  query: string;
  params: unknown[];
}

// Neon's driver speaks HTTPS, plain Postgres does not. This takes the place of Neon's HTTP
// endpoint, so the tests go through the real driver and the real neonExecutor.
export function answerNeonFrom(pool: pg.Pool): void {
  neonConfig.fetchFunction = async (_url: string, init: { body: string; headers: Record<string, string> }) => {
    const body = JSON.parse(init.body) as WireQuery | { queries: WireQuery[] };
    const client = await pool.connect();
    const run = async ({ query, params }: WireQuery) => {
      // Raw text and arrays, as Neon sends them.
      const types = { getTypeParser: () => (value: string) => value } as unknown as pg.CustomTypesConfig;
      const result = await client.query({ text: query, values: params, rowMode: "array", types });
      return { fields: result.fields, rows: result.rows, command: result.command, rowCount: result.rowCount };
    };
    try {
      if (!("queries" in body)) return Response.json(await run(body));
      if (init.headers["Neon-Batch-Isolation-Level"] !== "ReadCommitted") throw new Error("Expected read committed");
      await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      const results = [];
      for (const query of body.queries) results.push(await run(query));
      await client.query("COMMIT");
      return Response.json({ results });
    } catch (e) {
      await client.query("ROLLBACK").catch(() => undefined);
      const { message, code } = e as { message: string; code?: string };
      return Response.json({ message, code }, { status: 400 });
    } finally {
      client.release();
    }
  };
}
