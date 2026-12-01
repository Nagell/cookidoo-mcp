// Errors from Cookidoo calls, with the stage that failed, and the timeout wrapper every call uses.

export type LoginStage = "discovery" | "login-page" | "credentials" | "token" | "refresh";
export type ImageStage = "image-signature" | "image-upload";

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

// Every outside call gets a timeout, so a stalled answer cannot hold the shared
// login/refresh lock (and the tools of a warm instance) for Node's default 5 minutes.
export async function timed(call: (signal: AbortSignal) => Promise<Response>, ms: number, stage: LoginStage | ImageStage | "api", what: string): Promise<Response> {
  try {
    return await call(AbortSignal.timeout(ms));
  } catch (e) {
    if (e instanceof Error && e.name === "TimeoutError") throw new CookidooError(stage, 0, `${what} did not answer within ${ms / 1000} s`);
    throw e;
  }
}
