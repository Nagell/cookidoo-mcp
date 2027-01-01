import { deriveKeys, type Keys } from "../auth/tokens.js";

export interface ServerConfig {
  baseUrl: string;
  resource: string;
  // The project repository (REPO_URL); the pages link to it, the info page also to the skill download there.
  repoUrl: string;
  // Who runs this server; both pages show it.
  operator: { name: string; contact: string };
  databaseUrl: string;
  // Vercel sends it with the daily cleanup job.
  cronSecret: string;
  keys: Keys;
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

// The address of this server without a path: the Origin check compares with exactly this text,
// and the cookies are bound to paths right below it.
function publicBaseUrl(value: string): string {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  const local = url?.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!url || !(url.protocol === "https:" || local) || url.href !== `${url.origin}/`) {
    throw new Error(`PUBLIC_BASE_URL must be the https address of this server without a path (got "${value}")`);
  }
  return url.origin;
}

// The repository as a web address the info page can link to: https, without a trailing
// slash or ".git", so a copied clone URL still gives a working skill download link.
function repoUrl(value: string): string {
  const url = value.replace(/\/+$/, "").replace(/\.git$/, "");
  if (!/^https:\/\/[^/\s]+\/\S+$/.test(url)) throw new Error(`REPO_URL must be the https address of the repository, e.g. https://github.com/<you>/cookidoo-mcp (got "${value}")`);
  return url;
}

// The values of these two are secrets, so the errors do not repeat them.
function databaseUrl(value: string): string {
  if (!/^postgres(ql)?:\/\/\S+$/.test(value)) throw new Error("DATABASE_URL must start with postgres:// or postgresql://");
  return value;
}

function cronSecret(value: string): string {
  if (!/^[\x21-\x7e]{16,}$/.test(value)) throw new Error("CRON_SECRET must have at least 16 characters, without spaces (generate it with: openssl rand -hex 32)");
  return value;
}

// Settings from the environment; a missing or wrong variable stops startup.
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const baseUrl = publicBaseUrl(required(env, "PUBLIC_BASE_URL").replace(/\/+$/, ""));
  return {
    baseUrl,
    resource: `${baseUrl}/mcp`,
    repoUrl: repoUrl(required(env, "REPO_URL")),
    operator: { name: required(env, "OPERATOR_NAME"), contact: required(env, "OPERATOR_CONTACT") },
    databaseUrl: databaseUrl(required(env, "DATABASE_URL")),
    cronSecret: cronSecret(required(env, "CRON_SECRET")),
    keys: deriveKeys(required(env, "AUTH_SECRET")),
  };
}
