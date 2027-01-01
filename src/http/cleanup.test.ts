import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FUNCTION_LIMIT_MS } from "../accounts/connection-session.js";
import { fakeCookidoo } from "../../test/support/fake-cookidoo.js";
import { BASE, Browser, connect, CRON_SECRET, testApp, type App } from "../../test/support/test-app.js";

const DAY = 86_400;
const vercel = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as {
  crons: Array<{ path: string; schedule: string }>;
  headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  functions: Record<string, { maxDuration: number }>;
};
const run = (app: App, authorization?: string) => app.request(`${BASE}${vercel.crons[0]!.path}`, { headers: authorization ? { Authorization: authorization } : {} });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the daily job", () => {
  it("deletes what is out of date", async () => {
    fakeCookidoo();
    const { app, db } = testApp();
    await connect(new Browser(app));
    db.advance(61 * DAY);
    const res = await run(app, `Bearer ${CRON_SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: { attempts: 1, tickets: 1, connections: 1, users: 1 } });
    expect([db.users.size, db.connections.size]).toEqual([0, 0]);
  });

  it("answers 401 to a stranger and deletes nothing", async () => {
    fakeCookidoo();
    const { app, db } = testApp();
    await connect(new Browser(app));
    db.advance(61 * DAY);
    for (const authorization of [undefined, "Bearer ", `Bearer ${CRON_SECRET}x`, `Bearer ${CRON_SECRET.slice(0, -1)}`, CRON_SECRET, `bearer ${CRON_SECRET}`]) {
      expect((await run(app, authorization)).status, authorization).toBe(401);
    }
    expect(db.connections.size).toBe(1);
  });

  it("runs once a day, which is all that Vercel's free plan allows", () => {
    expect(vercel.crons).toHaveLength(1);
    expect(vercel.crons[0]!.schedule).toMatch(/^\d+ \d+ \* \* \*$/);
  });
});

describe("vercel.json", () => {
  it("gives a request the time that a token refresh counts on", () => {
    expect(vercel.functions["api/index.ts"]!.maxDuration * 1000).toBe(FUNCTION_LIMIT_MS);
  });

  it("sends the security headers with the pages and their files, and nowhere else", () => {
    const [{ source, headers }] = vercel.headers as [(typeof vercel.headers)[0]];
    // Vercel reads this source the same way; a pattern such as /login/:path* would miss /login/.
    const matches = (path: string) => new RegExp(`^${source}$`).test(path);
    for (const path of ["/login/", "/login/login.js", "/account", "/account/", "/account/account.js", "/ui/theme.css"]) expect(matches(path), path).toBe(true);
    for (const path of ["/", "/mcp", "/token", "/authorize"]) expect(matches(path), path).toBe(false);
    const values = Object.fromEntries(headers.map(({ key, value }) => [key, value]));
    expect(values).toMatchObject({ "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
    const design = readFileSync(new URL("../../openspec/changes/add-login-page/design.md", import.meta.url), "utf8");
    expect(design).toContain(`\`${values["Content-Security-Policy"]}\``);
  });
});
