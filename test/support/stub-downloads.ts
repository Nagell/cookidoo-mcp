// Runs before every test file (vitest.config.ts): image downloads go through the global fetch,
// which the tests stub, instead of opening a real connection.
// src/services/pinned-fetch.test.ts tests the real one.

import { vi } from "vitest";

vi.mock("../../src/services/pinned-fetch.js", () => ({
  pinnedFetch: vi.fn((url: URL, _addresses: string[], init: RequestInit) => fetch(url, { ...init, redirect: "manual" })),
}));
