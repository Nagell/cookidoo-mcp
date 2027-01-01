import { neon } from "@neondatabase/serverless";
import type { Row, SqlExecutor } from "./database.js";

// SQL over HTTPS to Neon. It keeps no connection open, so one per instance is enough.
export function neonExecutor(connectionString: string): SqlExecutor {
  const sql = neon(connectionString);
  return {
    async execute(statements, signal) {
      const fetchOptions = { signal };
      const [first] = statements;
      if (first && statements.length === 1) return [(await sql.query(first.text, first.params, { fetchOptions })) as Row[]];
      // Read committed, so a statement after a lock sees what was saved while it waited.
      return (await sql.transaction(
        statements.map((s) => sql.query(s.text, s.params)),
        { fetchOptions, isolationLevel: "ReadCommitted" },
      )) as Row[][];
    },
  };
}
