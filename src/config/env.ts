import { deriveKeys, type Keys } from "../auth/tokens.js";

export interface AuthConfig {
  baseUrl: string;
  resource: string;
  // The project repository (REPO_URL); the info page links to it and to the skill download there.
  repoUrl: string;
  googleClientId: string;
  googleClientSecret: string;
  allowedEmails: Set<string>;
  keys: Keys;
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export interface CookidooConfig {
  email: string;
  password: string;
  country: string;
  locale: string;
}

// The repository as a web address the info page can link to: https, without a trailing
// slash or ".git", so a copied clone URL still gives a working skill download link.
function repoUrl(value: string): string {
  const url = value.replace(/\/+$/, "").replace(/\.git$/, "");
  if (!/^https:\/\/[^/\s]+\/\S+$/.test(url)) throw new Error(`REPO_URL must be the https address of the repository, e.g. https://github.com/<you>/cookidoo-mcp (got "${value}")`);
  return url;
}

// OAuth settings from the environment; a missing variable stops startup.
export function loadAuthConfig(
  env: NodeJS.ProcessEnv = process.env,
): AuthConfig {
  const baseUrl = required(env, "PUBLIC_BASE_URL").replace(/\/+$/, "");
  return {
    baseUrl,
    resource: `${baseUrl}/mcp`,
    repoUrl: repoUrl(required(env, "REPO_URL")),
    googleClientId: required(env, "GOOGLE_CLIENT_ID"),
    googleClientSecret: required(env, "GOOGLE_CLIENT_SECRET"),
    allowedEmails: new Set(
      required(env, "ALLOWED_EMAILS")
        .split(",")
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    ),
    keys: deriveKeys(required(env, "AUTH_SECRET")),
  };
}

// Only the emails in ALLOWED_EMAILS may use the server (case-insensitive).
export function isAllowedEmail(
  config: AuthConfig,
  email: unknown,
): email is string {
  return (
    typeof email === "string" && config.allowedEmails.has(email.toLowerCase())
  );
}

// The Cookidoo account the server writes to. Lenient, as before: a missing value only
// fails once Cookidoo is called, not at startup, so the OAuth routes keep working.
export function loadCookidooConfig(env: NodeJS.ProcessEnv = process.env): CookidooConfig {
  return {
    email: env.COOKIDOO_EMAIL ?? "",
    password: env.COOKIDOO_PASSWORD ?? "",
    country: env.COOKIDOO_COUNTRY ?? "de",
    locale: env.COOKIDOO_LOCALE ?? "de-DE",
  };
}
