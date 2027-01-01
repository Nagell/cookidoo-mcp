// What /mcp does with anything but POST, and how the real SDK client takes it.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAccountStore } from "../../test/support/fake-account-store.js";
import { fakeCookidoo } from "../../test/support/fake-cookidoo.js";
import { BASE, Browser, connect, testApp } from "../../test/support/test-app.js";

beforeEach(() => {
  fakeCookidoo();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function signedIn() {
  const db = fakeAccountStore();
  const accounts = vi.fn(() => db.store);
  const lookups = vi.spyOn(db.store, "useConnection");
  const { app } = testApp({ accounts });
  const t = await connect(new Browser(app));
  accounts.mockClear();
  return { app, db, accounts, lookups, Authorization: `Bearer ${t.access_token}` };
}

describe("/mcp without POST", () => {
  it.each(["GET", "DELETE", "PUT"])("answers %s with 405 and never asks the database", async (method) => {
    const { app, db, accounts, Authorization } = await signedIn();
    db.setUnavailable(true);
    const res = await app.request(`${BASE}/mcp`, { method, headers: { Authorization, Accept: "text/event-stream" } });
    expect([res.status, res.headers.get("allow")]).toEqual([405, "POST"]);
    expect(accounts).not.toHaveBeenCalled();
  });

  it("still shows the way to the sign-in without a valid token", async () => {
    const { app, db } = await signedIn();
    db.setUnavailable(true);
    for (const method of ["GET", "DELETE"]) {
      for (const token of ["", "Bearer not-a-token"]) {
        const res = await app.request(`${BASE}/mcp`, { method, headers: { Authorization: token, Accept: "text/event-stream" } });
        expect(res.status).toBe(401);
        expect(res.headers.get("www-authenticate")).toContain("resource_metadata=");
      }
    }
  });
});

describe("the SDK client", () => {
  it("connects, calls a tool and does not come back while it is idle", async () => {
    const { app, lookups, Authorization } = await signedIn();
    const requests: Array<[string | undefined, number]> = [];
    const errors: unknown[] = [];
    const transport = new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), {
      requestInit: { headers: { Authorization } },
      reconnectionOptions: { initialReconnectionDelay: 10, maxReconnectionDelay: 10, reconnectionDelayGrowFactor: 1, maxRetries: 5 },
      fetch: async (url, init) => {
        const res = await app.request(url.toString(), init);
        requests.push([init?.method, res.status]);
        // Vercel cuts every answer after its time limit; here at once.
        if (!res.headers.get("content-type")?.includes("text/event-stream")) return res;
        await res.body?.cancel();
        return new Response(new ReadableStream({ start: (c) => c.close() }), { status: res.status, headers: res.headers });
      },
    });
    const client = new Client({ name: "test", version: "0" });
    client.onerror = (e) => errors.push(e);
    await client.connect(transport);
    expect((await client.listTools()).tools.length).toBeGreaterThan(0);
    expect((await client.callTool({ name: "list_recipes", arguments: {} })).isError).not.toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await client.close();

    expect(requests.filter(([method]) => method === "GET")).toEqual([["GET", 405]]);
    expect(lookups).toHaveBeenCalledTimes(requests.filter(([method]) => method === "POST").length);
    expect(errors).toEqual([]);
  });
});
