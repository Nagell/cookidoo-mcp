import { hkdfSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { deriveKeys } from "../auth/tokens.js";
import { hashAttempt } from "./attempt-hashes.js";
import { createConnectionKey, decryptTokens, encryptTokens, TokensUnreadableError } from "./token-encryption.js";

const tokens = { accessToken: "access-secret", refreshToken: "refresh-secret", accessExpiresAt: 1_800_000_000_000 };
const AUTH_SECRET = Buffer.from(Array.from({ length: 32 }, (_, i) => i + 1)).toString("base64");

describe("token encryption", () => {
  it("returns the tokens with the key of the connection", async () => {
    const key = createConnectionKey();
    expect(Buffer.from(key, "base64url")).toHaveLength(32);
    expect(await decryptTokens(key, "c1", await encryptTokens(key, "c1", tokens))).toEqual(tokens);
  });

  it("makes a new key for every connection and a new ciphertext every time", async () => {
    const key = createConnectionKey();
    expect(createConnectionKey()).not.toBe(key);
    expect(await encryptTokens(key, "c1", tokens)).not.toBe(await encryptTokens(key, "c1", tokens));
  });

  it("cannot be read with the database and every server secret", async () => {
    const encrypted = await encryptTokens(createConnectionKey(), "c1", tokens);
    // The stored value shows neither content nor connection, in no part of the JWE.
    const visible = encrypted.split(".").map((part) => Buffer.from(part, "base64url").toString("latin1")).join(" ");
    expect(visible).not.toMatch(/secret|c1/);
    const keys = deriveKeys(AUTH_SECRET);
    const raw = Buffer.from(AUTH_SECRET, "base64");
    const candidates = [raw, keys.enc, keys.sign, new Uint8Array(hkdfSync("sha256", raw, "", "c1", 32)), createConnectionKey()];
    for (const key of candidates) {
      const text = typeof key === "string" ? key : Buffer.from(key).toString("base64url");
      await expect(decryptTokens(text, "c1", encrypted)).rejects.toThrow(TokensUnreadableError);
    }
  });

  it("refuses the row of another connection, even with the right key", async () => {
    const key = createConnectionKey();
    await expect(decryptTokens(key, "c2", await encryptTokens(key, "c1", tokens))).rejects.toThrow(TokensUnreadableError);
  });

  it("refuses changed data and a malformed key", async () => {
    const key = createConnectionKey();
    const parts = (await encryptTokens(key, "c1", tokens)).split(".");
    parts[3] = `${parts[3]?.startsWith("A") ? "B" : "A"}${parts[3]?.slice(1)}`;
    await expect(decryptTokens(key, "c1", parts.join("."))).rejects.toThrow(TokensUnreadableError);
    await expect(decryptTokens(key, "c1", "not encrypted")).rejects.toThrow(TokensUnreadableError);
    await expect(decryptTokens("short", "c1", parts.join("."))).rejects.toThrow(TokensUnreadableError);
  });
});

describe("hashAttempt", () => {
  const keys = deriveKeys(AUTH_SECRET);

  it("counts the same email in any spelling together", () => {
    expect(hashAttempt(keys, " Anna@Example.com ", "192.0.2.1")).toEqual(hashAttempt(keys, "anna@example.com", "192.0.2.1"));
  });

  it("depends on the value, its kind and AUTH_SECRET", () => {
    const { emailHash, ipHash } = hashAttempt(keys, "same", "same");
    const other = deriveKeys(Buffer.from(AUTH_SECRET, "base64").reverse().toString("base64"));
    expect(new Set([emailHash, ipHash, hashAttempt(keys, "else", "").emailHash, hashAttempt(other, "same", "").emailHash]).size).toBe(4);
    expect(emailHash).not.toContain("same");
  });
});
