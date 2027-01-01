import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { deriveKeys } from "../auth/tokens.js";
import { hashAttempt } from "./attempt-hashes.js";

const keys = deriveKeys(randomBytes(32).toString("base64"));
const hash = (email: string) => hashAttempt(keys, email, "203.0.113.7").emailHash;

describe("hashAttempt", () => {
  it("counts the ways to write one email address as one", () => {
    const plain = hash("me@example.com");
    const wide = "\uff4d\uff45@example.com";
    for (const same of ["ME@Example.com", " me@example.com\n", wide, wide.toUpperCase(), "\u3000me@example.com", "me@\u24d4xample.com"]) expect(hash(same), same).toBe(plain);
    // One letter with a dot, and the same as letter and dot.
    expect(hash("m\u00fcller@example.com")).toBe(hash("mu\u0308ller@example.com"));
    for (const other of ["me@example.org", "m.e@example.com", "me+1@example.com"]) expect(hash(other), other).not.toBe(plain);
  });
});
