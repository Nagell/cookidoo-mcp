// Request middleware for the HTTP app.

import { RateLimitError } from "../domain/errors.js";

// Best-effort, per instance: at most `max` calls per user within `windowMs`.
export function createRateLimiter(max = 20, windowMs = 10 * 60_000) {
  const calls = new Map<string, number[]>();
  return (user: string) => {
    const now = Date.now();
    const recent = (calls.get(user) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      calls.set(user, recent);
      throw new RateLimitError(Math.ceil((windowMs - (now - recent[0]!)) / 1000));
    }
    recent.push(now);
    calls.set(user, recent);
  };
}
