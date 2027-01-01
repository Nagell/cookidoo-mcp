// Every query goes through here: it waits for a sleeping database, repeats what may be
// repeated and gives up after a fixed time per request.

export type Row = Record<string, unknown>;

export interface Statement {
  text: string;
  params?: unknown[];
}

// Sends the statements once, several of them as one transaction (read committed), and
// returns the rows of each. Errors are passed on as they are; Database sorts them.
export interface SqlExecutor {
  execute(statements: Statement[], signal: AbortSignal): Promise<Row[][]>;
}

// The database did not answer, or its plan limit is reached. Callers answer 503 and must
// never treat this as a missing connection.
export class DatabaseUnavailableError extends Error {
  override name = "DatabaseUnavailableError";

  constructor(cause?: unknown) {
    super("The database is unavailable", { cause });
  }
}

export const REQUEST_BUDGET_MS = 15_000;
export const ATTEMPT_TIMEOUT_MS = 4_000;
export const MAX_ATTEMPTS = 3;
const FIRST_PAUSE_MS = 300;

type ErrorKind = "retry" | "unavailable" | "sql";

// A text that Neon's driver gives every answer except 200 and 400. It offers the status
// nowhere else; neon.test.ts notices when a new driver version changes it.
const HTTP_STATUS = /^Server error \(HTTP status (\d{3})\)/;
const SQLSTATE = /^[0-9FHPX][0-9A-Z]{4}$/;

function kindOf(error: unknown): ErrorKind {
  const { code, message, name, sourceError } = (error ?? {}) as { code?: unknown; message?: unknown; name?: unknown; sourceError?: unknown };
  if (typeof code === "string" && SQLSTATE.test(code)) {
    // Connection lost, server shutting down or starting, too many connections.
    if (code.startsWith("08") || /^57P0[123]$/.test(code) || code === "53300") return "retry";
    // Ended by Postgres in favour of another transaction, and undone completely.
    if (code === "40P01" || code === "40001") return "retry";
    // Out of resources (Neon's plan limits too) or an internal error of the database.
    if (code.startsWith("53") || code.startsWith("XX")) return "unavailable";
    return "sql";
  }
  const status = typeof message === "string" ? HTTP_STATUS.exec(message)?.[1] : undefined;
  if (status) return Number(status) >= 500 ? "retry" : "unavailable";
  // Neon refused the request before it reached Postgres (400 without an SQL code).
  if (name === "NeonDbError" && !sourceError) return "unavailable";
  // Everything else never got a complete answer: network errors, timeouts, a cut-off body.
  return "retry";
}

// Growing and random, so that waiting instances do not all come back at the same moment.
function pauseBefore(attempt: number): number {
  return FIRST_PAUSE_MS * 3 ** (attempt - 2) * (0.5 + Math.random() / 2);
}

// Make one per request: the time budget covers all queries of the request together.
export class Database {
  private readonly executor: SqlExecutor;
  // Only time spent here counts, not the waiting for Cookidoo or for a lease in between.
  private remainingMs: number;

  constructor(executor: SqlExecutor, budgetMs = REQUEST_BUDGET_MS) {
    this.executor = executor;
    this.remainingMs = budgetMs;
  }

  // One statement. It may run twice if an answer is lost, so writes must be safe to repeat.
  async query(text: string, params: unknown[] = []): Promise<Row[]> {
    const [rows] = await this.transaction([{ text, params }]);
    return rows ?? [];
  }

  // Several statements that succeed or fail together; the same rule about repeating applies.
  async transaction(statements: Statement[]): Promise<Row[][]> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      if (attempt > 1) {
        const pause = pauseBefore(attempt);
        if (pause >= this.remainingMs) break;
        await this.timed(() => new Promise((resolve) => setTimeout(resolve, pause)));
      }
      if (this.remainingMs <= 0) break;
      try {
        return await this.timed(() => this.attempt(statements, Math.min(ATTEMPT_TIMEOUT_MS, this.remainingMs)));
      } catch (e) {
        const kind = kindOf(e);
        if (kind === "sql") throw e;
        lastError = e;
        if (kind === "unavailable") break;
      }
    }
    // The only place that knows why, such as Neon's plan limit (402). The message only: the error
    // object may hold the query.
    console.error(JSON.stringify({ database: "unavailable", cause: lastError instanceof Error ? lastError.message.slice(0, 200) : "no time left" }));
    throw new DatabaseUnavailableError(lastError);
  }

  private async timed<T>(work: () => Promise<T>): Promise<T> {
    const start = performance.now();
    try {
      return await work();
    } finally {
      this.remainingMs -= performance.now() - start;
    }
  }

  // The race ends the wait even if the executor does not react to the signal.
  private async attempt(statements: Statement[], timeoutMs: number): Promise<Row[][]> {
    const abort = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error(`No answer from the database within ${Math.round(timeoutMs)} ms`);
        reject(error);
        abort.abort(error);
      }, timeoutMs);
    });
    try {
      return await Promise.race([this.executor.execute(statements, abort.signal), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}
