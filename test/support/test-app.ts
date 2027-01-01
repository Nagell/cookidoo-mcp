// The whole app with fakes around it, and a browser that keeps cookies as a real one does.

import { createHash, randomBytes } from "node:crypto";
import type { AccountStore } from "../../src/accounts/store.js";
import { loadConfig } from "../../src/config/env.js";
import { keepEndpoints } from "../../src/cookidoo/auth.js";
import { createApp } from "../../src/http/app.js";
import { fakeAccountStore } from "./fake-account-store.js";
import { fakeAccount } from "./fake-cookidoo.js";

export const BASE = "https://mcp.example.test";
export const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
export const CRON_SECRET = "cron-secret-for-tests-only";
const SECRET = randomBytes(32).toString("base64");

export const testEnv = (overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv => ({
  PUBLIC_BASE_URL: BASE,
  REPO_URL: "https://github.com/example/cookidoo-mcp",
  OPERATOR_NAME: "Example Name",
  OPERATOR_CONTACT: "contact@example.com",
  DATABASE_URL: "postgres://user:db-password@localhost/db",
  CRON_SECRET,
  AUTH_SECRET: SECRET,
  ...overrides,
});

export const testConfig = (overrides: Record<string, string | undefined> = {}) => loadConfig(testEnv(overrides));

export function testApp(opts: { env?: Record<string, string | undefined>; accounts?: () => AccountStore } = {}) {
  const db = fakeAccountStore();
  const config = testConfig(opts.env);
  const app = createApp({ config, accounts: opts.accounts ?? (() => db.store), endpoints: keepEndpoints() });
  return { app, db, config };
}

export type App = ReturnType<typeof testApp>["app"];

export interface Cookie {
  value: string;
  path: string;
  attributes: string;
}

export class Browser {
  readonly cookies = new Map<string, Cookie>();

  constructor(
    readonly app: App,
    readonly base = BASE,
    readonly ip = "203.0.113.7",
  ) {}

  async request(path: string, init: RequestInit = {}): Promise<Response> {
    const { pathname } = new URL(path, this.base);
    const cookies = [...this.cookies].filter(([, { path: p }]) => pathname === p || pathname.startsWith(`${p}/`));
    const headers = new Headers({ "X-Forwarded-For": this.ip, Cookie: cookies.map(([name, { value }]) => `${name}=${value}`).join("; ") });
    new Headers(init.headers).forEach((value, name) => headers.set(name, value));
    const res = await this.app.request(new URL(path, this.base).toString(), { ...init, headers });
    for (const line of res.headers.getSetCookie()) {
      const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
      if (/max-age=0(;|$)/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, { value, path: /path=([^;]+)/i.exec(line)?.[1] ?? "/", attributes: line.slice(line.indexOf(";") + 1) });
    }
    return res;
  }

  // As the pages send it: JSON with this server's own Origin.
  post(path: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
    return this.request(path, { method: "POST", headers: { Origin: this.base, "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  }

  // Opens an address that leads to the login page; returns the address of its session.
  async openLogin(path: string): Promise<string> {
    const location = (await this.request(path)).headers.get("location") ?? "";
    if (!location.startsWith("/login/?r=")) throw new Error(`No login page but ${location}`);
    return `/login/session${location.slice("/login/".length)}`;
  }

  login(session: string, form: Record<string, unknown> = {}): Promise<Response> {
    return this.post(session, { ...fakeAccount, site: "de-DE", ...form });
  }
}

export const verifier = randomBytes(32).toString("base64url");
export const challenge = createHash("sha256").update(verifier).digest("base64url");

export function register(app: App, redirectUris: string[] = [CALLBACK], name = "Claude", base = BASE) {
  return app.request(`${base}/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_name: name, redirect_uris: redirectUris }),
  });
}

export const clientId = async (app: App, redirectUris?: string[], name?: string, base?: string) =>
  ((await (await register(app, redirectUris, name, base)).json()) as { client_id: string }).client_id;

export const authorizePath = (id: string, params: Record<string, string> = {}) =>
  `/authorize?${new URLSearchParams({ response_type: "code", client_id: id, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256", state: "client-state", ...params })}`;

export function token(app: App, fields: Record<string, string>, base = BASE) {
  return app.request(`${base}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });
}

export interface ClientTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

// A complete sign-in up to the code.
export async function codeFor(browser: Browser, id: string, form: Record<string, unknown> = {}): Promise<string> {
  const res = await browser.login(await browser.openLogin(authorizePath(id)), form);
  const body = (await res.json()) as { redirect?: string };
  return new URL(body.redirect ?? "").searchParams.get("code") ?? "";
}

export async function connect(browser: Browser, form: Record<string, unknown> = {}, name = "Claude"): Promise<ClientTokens & { client_id: string }> {
  const id = await clientId(browser.app, undefined, name);
  const code = await codeFor(browser, id, form);
  const res = await token(browser.app, { grant_type: "authorization_code", code, code_verifier: verifier, client_id: id, redirect_uri: CALLBACK });
  return { ...((await res.json()) as ClientTokens), client_id: id };
}

export function mcp(app: App, accessToken: string | undefined, method: string, params: Record<string, unknown> = {}) {
  return app.request(`${BASE}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

export async function callTool(app: App, accessToken: string, name: string, args: Record<string, unknown> = {}) {
  const res = await mcp(app, accessToken, "tools/call", { name, arguments: args });
  const { result } = (await res.json()) as { result: { isError?: boolean; content: Array<{ text: string }> } };
  return { isError: result.isError === true, body: JSON.parse(result.content[0]!.text) as Record<string, unknown> };
}

// The ticket of the link that account_settings returns.
export async function ticketFor(app: App, accessToken: string): Promise<string> {
  const { body } = await callTool(app, accessToken, "account_settings");
  return String(body.url).split("#t=")[1] ?? "";
}
