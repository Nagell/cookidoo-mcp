import { createHmac, hkdfSync } from "node:crypto";
import type { Keys } from "../auth/tokens.js";

export interface AttemptHashes {
  emailHash: string;
  ipHash: string;
}

// Keyed hashes for counting logins: without AUTH_SECRET nobody can test whether an email
// or address is in the table.
export function hashAttempt(keys: Keys, email: string, ip: string): AttemptHashes {
  const key = new Uint8Array(hkdfSync("sha256", keys.enc, new Uint8Array(0), "cookidoo-mcp/attempts", 32));
  const hash = (kind: string, value: string) => createHmac("sha256", key).update(`${kind}:${value}`).digest("base64url");
  // NFKC first: wide letters and the like would otherwise give more attempts for one address,
  // and it can turn special spaces into ordinary ones.
  return { emailHash: hash("email", email.normalize("NFKC").trim().toLowerCase()), ipHash: hash("ip", ip.trim().toLowerCase()) };
}
