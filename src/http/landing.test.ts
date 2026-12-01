import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fakeStore } from "../../test/support/fake-store.js";
import type { GoogleAuth } from "../auth/google.js";
import { loadAuthConfig } from "../config/env.js";
import { createApp } from "./app.js";
import { landingPage } from "./landing.js";

const BASE = "https://mcp.example.test";
const google: GoogleAuth = { authorizeUrl: () => "https://google.test", exchange: async () => ({ email: "x@example.com", emailVerified: true }) };
const app = createApp({
  config: loadAuthConfig({
    PUBLIC_BASE_URL: BASE,
    REPO_URL: "https://github.com/someone/cookidoo-fork/",
    GOOGLE_CLIENT_ID: "g",
    GOOGLE_CLIENT_SECRET: "s",
    ALLOWED_EMAILS: "me@example.com",
    AUTH_SECRET: randomBytes(32).toString("base64"),
  }),
  google,
  store: fakeStore().store,
});
const get = (path: string, headers: Record<string, string> = {}) => app.request(`${BASE}${path}`, { headers });
const BROWSER = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";

describe("info page", () => {
  it("shows this server's own /mcp address, the steps and the skill download, in German and English", async () => {
    const res = await get("/", { Accept: BROWSER });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain(`<code>${BASE}/mcp</code>`);
    expect(html).toContain('href="https://github.com/someone/cookidoo-fork/raw/main/skills/cookidoo.skill"');
    expect(html).toContain('href="https://github.com/someone/cookidoo-fork"');
    expect(html).toContain("Eigenen Connector hinzufügen");
    expect(html).toContain("Add custom connector");
    expect(html).toContain('data-set-lang="de"');
    expect(html).toContain('data-set-lang="en"');
  });

  it("needs REPO_URL, so a fork cannot link to someone else's repository by accident", () => {
    expect(() => loadAuthConfig({ PUBLIC_BASE_URL: BASE, GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "s", ALLOWED_EMAILS: "me@example.com", AUTH_SECRET: randomBytes(32).toString("base64") })).toThrow(/REPO_URL/);
  });

  it("turns a clone URL into the web address and refuses one without https", () => {
    const env = { PUBLIC_BASE_URL: BASE, GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "s", ALLOWED_EMAILS: "me@example.com", AUTH_SECRET: randomBytes(32).toString("base64") };
    expect(loadAuthConfig({ ...env, REPO_URL: "https://github.com/me/fork.git/" }).repoUrl).toBe("https://github.com/me/fork");
    expect(() => loadAuthConfig({ ...env, REPO_URL: "github.com/me/fork" })).toThrow(/REPO_URL must be the https address/);
    expect(() => loadAuthConfig({ ...env, REPO_URL: "git@github.com:me/fork.git" })).toThrow(/REPO_URL/);
  });

  it("escapes the address", () => {
    expect(landingPage('https://x.test/"><script>', 'https://r.test/"><b>')).not.toMatch(/"><(script|b)>/);
  });
});

describe("opening /mcp in a browser", () => {
  it("redirects a plain browser visit to the info page", async () => {
    const res = await get("/mcp", { Accept: BROWSER });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/");
  });

  it("keeps the 401 sign-in hint for everything Claude sends", async () => {
    const hint = `Bearer resource_metadata="${BASE}/.well-known/oauth-protected-resource"`;
    const cases = [
      app.request(`${BASE}/mcp`, { method: "POST", headers: { Accept: "application/json, text/event-stream", "Content-Type": "application/json" }, body: "{}" }),
      get("/mcp", { Accept: "text/event-stream" }),
      get("/mcp", { Accept: "text/html, text/event-stream" }),
      get("/mcp", { Accept: BROWSER, Authorization: "Bearer not-a-token" }),
      get("/mcp"),
    ];
    for (const res of await Promise.all(cases)) {
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toContain(hint);
    }
  });
});
