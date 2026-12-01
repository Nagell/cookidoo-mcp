import { deriveKeys, type Keys } from "../crypto.js";

export interface AuthConfig {
  baseUrl: string;
  resource: string;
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

export function loadAuthConfig(
  env: NodeJS.ProcessEnv = process.env,
): AuthConfig {
  const baseUrl = required(env, "PUBLIC_BASE_URL").replace(/\/+$/, "");
  return {
    baseUrl,
    resource: `${baseUrl}/mcp`,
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

export function isAllowedEmail(
  config: AuthConfig,
  email: unknown,
): email is string {
  return (
    typeof email === "string" && config.allowedEmails.has(email.toLowerCase())
  );
}
