import { neonConfig } from "@neondatabase/serverless";
import { afterEach, describe, expect, it } from "vitest";
import { Database, DatabaseUnavailableError } from "./database.js";
import { neonExecutor } from "./neon.js";

// The driver puts the HTTP status only into its error text. These tests use the real driver,
// so an update that changes the text is noticed.
describe("neonExecutor errors", () => {
  afterEach(() => {
    neonConfig.fetchFunction = undefined;
  });

  async function ask(answer: () => Response) {
    let calls = 0;
    neonConfig.fetchFunction = async () => {
      calls++;
      return answer();
    };
    const db = new Database(neonExecutor("postgresql://user:password@test.invalid/db"));
    const error = await db.query("SELECT 1").then(() => undefined, (e: unknown) => e);
    return { error, calls };
  }

  it.each([
    ["500", () => new Response("down", { status: 500 }), 3],
    ["no connection", () => { throw new TypeError("fetch failed"); }, 3],
    ["a cut-off body", () => new Response('{"rows": ['), 3],
    ["402", () => new Response("limit reached", { status: 402 }), 1],
    ["429", () => new Response("slow down", { status: 429 }), 1],
    ["400 from the proxy", () => Response.json({ message: "no such endpoint" }, { status: 400 }), 1],
  ])("%s means unavailable", async (_name, answer: () => Response, expected) => {
    const { error, calls } = await ask(answer);
    expect(error).toBeInstanceOf(DatabaseUnavailableError);
    expect(calls).toBe(expected);
  });

  it("an SQL error stays one", async () => {
    const { error, calls } = await ask(() => Response.json({ message: "syntax error", code: "42601" }, { status: 400 }));
    expect(error).toMatchObject({ name: "NeonDbError", code: "42601" });
    expect(calls).toBe(1);
  });
});
