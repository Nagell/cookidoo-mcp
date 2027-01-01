// Errors from Cookidoo calls, with the stage that failed, and the timeout wrapper every call uses.

import { snippet } from "./normalize.js";

export type LoginStage = "discovery" | "login-page" | "credentials" | "token" | "refresh" | "revoke" | "introspect";
export type ImageStage = "image-signature" | "image-upload";
type Stage = LoginStage | ImageStage | "api";

// A failed Cookidoo call: the stage (login step, image step or api), HTTP status and a body snippet.
export class CookidooError extends Error {
  constructor(
    readonly stage: LoginStage | ImageStage | "api",
    readonly status: number,
    message: string,
    readonly body?: string,
    readonly moderated = false,
  ) {
    super(message);
    this.name = "CookidooError";
  }
}

// Cookidoo refused email or password. Every other failed login is a plain CookidooError.
export class InvalidCredentialsError extends CookidooError {
  constructor(status: number) {
    super("credentials", status, "Login rejected: check email and password");
    this.name = "InvalidCredentialsError";
  }
}

// Cookidoo refused the refresh token itself: it ended, was revoked or was already replaced.
export class RefreshRefusedError extends CookidooError {
  constructor(status: number) {
    super("refresh", status, "Cookidoo refused the refresh token");
    this.name = "RefreshRefusedError";
  }
}

// Stage, status and message only: messages never hold credentials or tokens, a body might.
export function logCookidooFailure(during: string, e: unknown): void {
  const details = e instanceof CookidooError ? { stage: e.stage, status: e.status, message: e.message } : { error: e instanceof Error ? e.name : "unknown" };
  console.error(JSON.stringify({ cookidoo: during, ...details }));
}

// Every outside call gets a timeout, so a stalled answer cannot hold the shared
// login/refresh lock (and the tools of a warm instance) for Node's default 5 minutes.
export async function timed<T>(call: (signal: AbortSignal) => Promise<T>, ms: number, stage: Stage, what: string): Promise<T> {
  try {
    return await call(AbortSignal.timeout(ms));
  } catch (e) {
    if (e instanceof Error && e.name === "TimeoutError") throw new CookidooError(stage, 0, `${what} did not answer within ${Math.ceil(ms / 1000)} s`);
    // fetch reports a failed connection as a TypeError; its cause may name the reason (ECONNREFUSED, say).
    if (e instanceof TypeError && e.cause !== undefined) {
      const code = (e.cause as { code?: unknown } | null)?.code;
      throw new CookidooError(stage, 0, `${what} could not be reached${typeof code === "string" ? ` (${code})` : ""}`);
    }
    throw e;
  }
}

// One request and its whole body under one timeout, so a body that stalls is reported with its stage too.
export function fetchText(url: string, init: RequestInit, ms: number, stage: Stage, what: string): Promise<{ res: Response; text: string }> {
  return timed(async (signal) => {
    const res = await fetch(url, { ...init, signal });
    return { res, text: await res.text() };
  }, ms, stage, what);
}

// The parsed JSON body, or a CookidooError with the stage when the answer is not JSON (a login or challenge page, say).
export function parseJson(text: string, status: number, stage: Stage, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new CookidooError(stage, status, `${what} answered with something other than JSON`, snippet(text));
  }
}
