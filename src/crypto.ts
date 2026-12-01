// Stateless tokens: everything the OAuth server issues is a JWS (signed) or a
// JWE (encrypted) under keys derived from AUTH_SECRET. Rotating AUTH_SECRET
// invalidates every client_id, code and token at once.

import { hkdfSync } from "node:crypto";
import {
  EncryptJWT,
  SignJWT,
  jwtDecrypt,
  jwtVerify,
  type JWTPayload,
} from "jose";

// cid = client_id, par = pending authorization request, code = authorization
// code, at = access token, rt = refresh token. The type is checked on every
// read so one kind of token can never be used as another.
export type TokenType = "cid" | "par" | "code" | "at" | "rt";

export interface Keys {
  sign: Uint8Array;
  enc: Uint8Array;
}

export interface TokenOptions {
  ttlSeconds?: number;
  audience?: string;
  issuer?: string;
}

export type Claims = JWTPayload & Record<string, unknown>;

export function deriveKeys(secret: string): Keys {
  // Node's base64 decoder silently skips characters outside the alphabet, so a long
  // passphrase could pass a byte count. Require real base64 (it must round-trip) of at
  // least 32 bytes, and refuse one repeated byte, the most common placeholder.
  const raw = Buffer.from(secret, "base64");
  const canonical = raw.toString("base64");
  const strictBase64 = secret.replace(/=+$/, "") === canonical.replace(/=+$/, "");
  if (!strictBase64 || raw.length < 32 || raw.every((byte) => byte === raw[0]))
    throw new Error(
      "AUTH_SECRET must be at least 32 random bytes, base64-encoded (generate it with: openssl rand -base64 32)",
    );
  const derive = (info: string) =>
    new Uint8Array(hkdfSync("sha256", raw, new Uint8Array(0), info, 32));
  return { sign: derive("cookidoo-mcp/sign"), enc: derive("cookidoo-mcp/enc") };
}

function withOptions<T extends SignJWT | EncryptJWT>(
  jwt: T,
  opts: TokenOptions,
): T {
  jwt.setIssuedAt();
  if (opts.ttlSeconds !== undefined)
    jwt.setExpirationTime(Math.floor(Date.now() / 1000) + opts.ttlSeconds);
  if (opts.audience) jwt.setAudience(opts.audience);
  if (opts.issuer) jwt.setIssuer(opts.issuer);
  return jwt;
}

function checkType(payload: Claims, typ: TokenType): Claims {
  if (payload.typ !== typ) throw new Error(`Wrong token type: expected ${typ}`);
  return payload;
}

export function sign(
  keys: Keys,
  typ: TokenType,
  claims: Record<string, unknown>,
  opts: TokenOptions = {},
): Promise<string> {
  return withOptions(
    new SignJWT({ ...claims, typ }).setProtectedHeader({ alg: "HS256" }),
    opts,
  ).sign(keys.sign);
}

export async function verify(
  keys: Keys,
  typ: TokenType,
  token: string,
  opts: TokenOptions = {},
): Promise<Claims> {
  const { payload } = await jwtVerify(token, keys.sign, {
    algorithms: ["HS256"],
    audience: opts.audience,
    issuer: opts.issuer,
  });
  return checkType(payload as Claims, typ);
}

export function seal(
  keys: Keys,
  typ: TokenType,
  claims: Record<string, unknown>,
  opts: TokenOptions = {},
): Promise<string> {
  return withOptions(
    new EncryptJWT({ ...claims, typ }).setProtectedHeader({
      alg: "dir",
      enc: "A256GCM",
    }),
    opts,
  ).encrypt(keys.enc);
}

export async function unseal(
  keys: Keys,
  typ: TokenType,
  token: string,
): Promise<Claims> {
  const { payload } = await jwtDecrypt(token, keys.enc, {
    keyManagementAlgorithms: ["dir"],
    contentEncryptionAlgorithms: ["A256GCM"],
  });
  return checkType(payload as Claims, typ);
}
