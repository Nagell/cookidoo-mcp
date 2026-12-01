// Invalid tool input, found before any Cookidoo call. The message goes back to Claude.
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

// The caller made too many tool calls; the message says when to try again.
export class RateLimitError extends Error {
  constructor(retryAfterSeconds: number) {
    super(`Too many tool calls. Try again in ${retryAfterSeconds} seconds.`);
    this.name = "RateLimitError";
  }
}
