import { describe, expect, it } from "vitest";
import { BASE, testConfig, testEnv } from "../../test/support/test-app.js";
import { loadConfig } from "./env.js";

describe("configuration", () => {
  it("needs every variable, without repeating a value", () => {
    for (const name of Object.keys(testEnv())) {
      expect(() => testConfig({ [name]: " " }), name).toThrow(new RegExp(`^Missing environment variable ${name}$`));
    }
  });

  it("ignores the variables from before the account linking", () => {
    expect(Object.keys(testConfig({ ALLOWED_EMAILS: "x@example.com", COOKIDOO_PASSWORD: "x" }))).toEqual(Object.keys(loadConfig(testEnv())));
  });

  it("takes only an address without a path as PUBLIC_BASE_URL, because it is compared with Origin", () => {
    for (const value of [`${BASE}/`, "HTTPS://MCP.Example.Test", "http://localhost:3000", "http://127.0.0.1:3000"]) {
      const { baseUrl } = testConfig({ PUBLIC_BASE_URL: value });
      expect(baseUrl).toBe(new URL(value).origin);
    }
    for (const value of ["mcp.example.test", "http://mcp.example.test", `${BASE}/app`, `${BASE}?x=1`, "https://user@mcp.example.test"]) {
      expect(() => testConfig({ PUBLIC_BASE_URL: value }), value).toThrow(/PUBLIC_BASE_URL must be/);
    }
  });

  it("turns a clone URL into the web address and refuses one without https", () => {
    expect(testConfig({ REPO_URL: "https://github.com/me/fork.git/" }).repoUrl).toBe("https://github.com/me/fork");
    expect(() => testConfig({ REPO_URL: "github.com/me/fork" })).toThrow(/REPO_URL must be the https address/);
    expect(() => testConfig({ REPO_URL: "git@github.com:me/fork.git" })).toThrow(/REPO_URL/);
  });

  it("refuses a wrong database address and a short cron secret without showing them", () => {
    const messageFor = (env: Record<string, string>) => {
      try {
        testConfig(env);
      } catch (e) {
        return String(e);
      }
      return "";
    };
    expect(messageFor({ DATABASE_URL: "mysql://me:hunter2@host/db" })).toMatch(/DATABASE_URL must start with/);
    expect(messageFor({ DATABASE_URL: "mysql://me:hunter2@host/db" })).not.toContain("hunter2");
    expect(messageFor({ CRON_SECRET: "too-short" })).toMatch(/at least 16/);
    expect(messageFor({ CRON_SECRET: "too-short" })).not.toContain("too-short");
  });
});
