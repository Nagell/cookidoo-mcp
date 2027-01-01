// The Cookidoo tokens of a connection, encrypted with a random key that only the AI client
// keeps (design D2). The server never stores or logs the key.

import { randomBytes } from "node:crypto";
import { CompactEncrypt, compactDecrypt } from "jose";
import { z } from "zod";

const tokensSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  // Milliseconds since 1970, like Date.now().
  accessExpiresAt: z.number(),
});

export type CookidooTokens = z.infer<typeof tokensSchema>;

const payloadSchema = z.object({ connection: z.string(), tokens: tokensSchema });

// Wrong key, changed data or the row of another connection. Says nothing about the content.
export class TokensUnreadableError extends Error {
  override name = "TokensUnreadableError";

  constructor() {
    super("The stored Cookidoo tokens cannot be read with this key");
  }
}

// 256 random bits as base64url, short enough to travel inside our own tokens.
export function createConnectionKey(): string {
  return randomBytes(32).toString("base64url");
}

function keyBytes(key: string): Uint8Array {
  const bytes = new Uint8Array(Buffer.from(key, "base64url"));
  if (bytes.length !== 32) throw new TokensUnreadableError();
  return bytes;
}

export function encryptTokens(key: string, connectionId: string, tokens: CookidooTokens): Promise<string> {
  const payload = JSON.stringify({ connection: connectionId, tokens });
  return new CompactEncrypt(new TextEncoder().encode(payload))
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .encrypt(keyBytes(key));
}

// The connection id inside must match, so a row copied to another connection is refused.
export async function decryptTokens(key: string, connectionId: string, encrypted: string): Promise<CookidooTokens> {
  const secret = keyBytes(key);
  try {
    const { plaintext } = await compactDecrypt(encrypted, secret, {
      keyManagementAlgorithms: ["dir"],
      contentEncryptionAlgorithms: ["A256GCM"],
    });
    const payload = payloadSchema.parse(JSON.parse(new TextDecoder().decode(plaintext)));
    if (payload.connection === connectionId) return payload.tokens;
  } catch {
    // The reason could contain parts of the content, so it is not passed on.
  }
  throw new TokensUnreadableError();
}
