import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CookidooClient } from "./client.js";
import { CookidooError, fetchText } from "./errors.js";

const CIAM = "https://ciam.prod.cookidoo.vorwerk-digital.com";
const cfg = { email: "me@example.com", password: "s3cret-pass", country: "de", locale: "de-DE" };

interface FakeOptions {
  loginPageStatus?: number;
  credentialsAccepted?: boolean;
  expiresIn?: number;
  refreshOk?: boolean;
  refreshStatus?: number;
  tokenBody?: string;
  rotateRefresh?: boolean;
  api?: (req: Request, call: number) => Response | Promise<Response>;
  cloudinary?: (req: Request) => Response | Promise<Response>;
}

// A fake CIAM + Cookidoo API. Counts calls per kind.
function fakeCookidoo(opts: FakeOptions = {}) {
  const calls = { discovery: 0, loginPage: 0, credentials: 0, codeGrant: 0, refresh: 0, api: 0 };
  const refreshTokensSeen: string[] = [];
  let state = "";
  let challenge = "";
  let refreshCounter = 0;

  const tokenResponse = (refresh: string | undefined) =>
    Response.json({ access_token: `access-${calls.codeGrant + calls.refresh}`, expires_in: opts.expiresIn ?? 43200, ...(refresh ? { refresh_token: refresh } : {}) });

  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (url.href === `${CIAM}/.well-known/openid-configuration`) {
      calls.discovery++;
      return Response.json({ authorization_endpoint: `${CIAM}/authz-srv/authz`, token_endpoint: `${CIAM}/token-srv/token` });
    }
    if (url.pathname === "/authz-srv/authz") {
      // The app-style login: public client mobile-android, PKCE S256, app redirect URI.
      const q = url.searchParams;
      if (q.get("client_id") !== "mobile-android" || q.get("code_challenge_method") !== "S256" || q.get("redirect_uri") !== "com.vorwerk.cookidoo://code-grant") {
        return new Response("bad authorize request", { status: 400 });
      }
      state = q.get("state") ?? "";
      challenge = q.get("code_challenge") ?? "";
      return new Response(null, { status: 302, headers: { Location: "https://eu.login.vorwerk.com/ciam/login", "Set-Cookie": "cidaas_sid=abc; Path=/" } });
    }
    if (url.href === "https://eu.login.vorwerk.com/ciam/login") {
      calls.loginPage++;
      const status = opts.loginPageStatus ?? 200;
      return new Response(status === 200 ? '<form><input type="hidden" name="requestId" value="req-123"></form>' : "blocked", { status });
    }
    if (url.href === `${CIAM}/login-srv/login`) {
      calls.credentials++;
      const form = new URLSearchParams(await req.text());
      if (req.method !== "POST" || form.get("requestId") !== "req-123" || form.get("username") !== cfg.email || form.get("password") !== cfg.password) {
        return new Response("Login failed", { status: 200 });
      }
      if (opts.credentialsAccepted === false) return new Response("Login failed", { status: 200 });
      return new Response(null, { status: 302, headers: { Location: `com.vorwerk.cookidoo://code-grant?code=code-1&state=${state}` } });
    }
    if (url.href === `${CIAM}/token-srv/token`) {
      const form = new URLSearchParams(await req.text());
      if (form.get("grant_type") === "authorization_code") {
        calls.codeGrant++;
        // The code from the redirect, and a verifier that matches the challenge from /authorize.
        const verifier = form.get("code_verifier") ?? "";
        const matches = createHash("sha256").update(verifier).digest("base64url") === challenge;
        if (form.get("code") !== "code-1" || !matches || form.get("client_id") !== "mobile-android") return new Response("invalid_grant", { status: 400 });
        if (opts.tokenBody !== undefined) return new Response(opts.tokenBody, { status: 200 });
        return tokenResponse("refresh-0");
      }
      calls.refresh++;
      refreshTokensSeen.push(form.get("refresh_token") ?? "");
      if (opts.refreshOk === false) return new Response("invalid_grant", { status: 400 });
      if (opts.refreshStatus) return new Response("unavailable", { status: opts.refreshStatus });
      refreshCounter++;
      return tokenResponse(opts.rotateRefresh === false ? undefined : `refresh-${refreshCounter}`);
    }
    if (url.host === "cookidoo.de") {
      calls.api++;
      // Only the bearer token from the login works.
      if (!/^Bearer access-\d+$/.test(req.headers.get("authorization") ?? "")) return new Response("no token", { status: 401 });
      if (opts.api) return opts.api(req, calls.api);
      return Response.json({ recipeId: "r1", recipeContent: { name: "Test" }, items: [] });
    }
    if (url.host === "api-eu.cloudinary.com" && opts.cloudinary) return opts.cloudinary(req);
    throw new Error(`unexpected fetch ${url.href}`);
  });

  vi.stubGlobal("fetch", fetchMock);
  return { calls, refreshTokensSeen, fetchMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("authentication", () => {
  it("logs in once on first use and caches the token", async () => {
    const fake = fakeCookidoo();
    const client = new CookidooClient(cfg);
    await client.getRecipe("r1");
    await client.getRecipe("r1");
    expect(fake.calls.codeGrant).toBe(1);
    expect(fake.calls.api).toBe(2);
    const apiCall = fake.fetchMock.mock.calls.find(([u]) => String(u).startsWith("https://cookidoo.de/"));
    expect(new Headers(apiCall?.[1]?.headers).get("authorization")).toBe("Bearer access-1");
  });

  it("refreshes once on 401 and retries the call once", async () => {
    const fake = fakeCookidoo({ api: (_req, n) => (n === 1 ? new Response("expired", { status: 401 }) : Response.json({ recipeId: "r1", recipeContent: { name: "Test" }, items: [] })) });
    const recipe = await new CookidooClient(cfg).getRecipe("r1");
    expect(recipe.id).toBe("r1");
    expect(fake.calls.refresh).toBe(1);
    expect(fake.calls.api).toBe(2);
  });

  it("falls back to one full login when the refresh is rejected", async () => {
    const fake = fakeCookidoo({ refreshOk: false, api: (_req, n) => (n === 1 ? new Response("expired", { status: 401 }) : Response.json({ recipeId: "r1", recipeContent: { name: "Test" }, items: [] })) });
    await new CookidooClient(cfg).getRecipe("r1");
    expect(fake.calls.refresh).toBe(1);
    expect(fake.calls.codeGrant).toBe(2);
    expect(fake.calls.api).toBe(2);
  });

  it("refreshes before the call when the token is about to expire", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const fake = fakeCookidoo();
    const client = new CookidooClient(cfg);
    await client.getRecipe("r1");
    vi.setSystemTime(Date.now() + 43200_000 - 30_000);
    await client.getRecipe("r1");
    expect(fake.calls.refresh).toBe(1);
    expect(fake.calls.api).toBe(2);
  });

  it("shares one refresh between concurrent calls", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const fake = fakeCookidoo();
    const client = new CookidooClient(cfg);
    await client.getRecipe("r1");
    vi.setSystemTime(Date.now() + 43200_000);
    await Promise.all([client.getRecipe("r1"), client.getRecipe("r1"), client.listRecipes()]);
    expect(fake.calls.refresh).toBe(1);
  });

  it("uses a rotated refresh token and keeps the old one when none is returned", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const rotating = fakeCookidoo();
    const client = new CookidooClient(cfg);
    await client.getRecipe("r1");
    for (let i = 0; i < 2; i++) {
      vi.setSystemTime(Date.now() + 43200_000);
      await client.getRecipe("r1");
    }
    expect(rotating.refreshTokensSeen).toEqual(["refresh-0", "refresh-1"]);

    vi.unstubAllGlobals();
    const fixed = fakeCookidoo({ rotateRefresh: false });
    const client2 = new CookidooClient(cfg);
    await client2.getRecipe("r1");
    for (let i = 0; i < 2; i++) {
      vi.setSystemTime(Date.now() + 43200_000);
      await client2.getRecipe("r1");
    }
    expect(fixed.refreshTokensSeen).toEqual(["refresh-0", "refresh-0"]);
  });

  it("reports a blocked login page with its stage, without retrying or logging the password", async () => {
    const logs = vi.spyOn(console, "log");
    const errors = vi.spyOn(console, "error");
    const fake = fakeCookidoo({ loginPageStatus: 403 });
    const err = await new CookidooClient(cfg).getRecipe("r1").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CookidooError);
    expect(err).toMatchObject({ stage: "login-page", status: 403 });
    expect(fake.calls.loginPage).toBe(1);
    expect(fake.calls.credentials).toBe(0);
    expect(fake.calls.api).toBe(0);
    const logged = [...logs.mock.calls, ...errors.mock.calls].flat().map(String).join(" ");
    expect(logged).not.toContain(cfg.password);
    expect(String((err as Error).message)).not.toContain(cfg.password);
  });

  it("reports rejected credentials at the credentials stage", async () => {
    const fake = fakeCookidoo({ credentialsAccepted: false });
    const err = await new CookidooClient(cfg).getRecipe("r1").catch((e: unknown) => e);
    expect(err).toMatchObject({ stage: "credentials" });
    expect(fake.calls.credentials).toBe(1);
    expect(fake.calls.codeGrant).toBe(0);
  });

  it("refuses a login redirect to an unexpected host", async () => {
    fakeCookidoo();
    const original = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes("/authz-srv/authz")) return new Response(null, { status: 302, headers: { Location: "https://evil.example/login" } });
      return original(input, init);
    });
    const err = await new CookidooClient(cfg).getRecipe("r1").catch((e: unknown) => e);
    expect(err).toMatchObject({ stage: "login-page" });
  });
});

describe("recipe operations", () => {
  it("creates, patches with the API field names, and lists", async () => {
    const bodies: Array<{ method: string; path: string; body: unknown }> = [];
    fakeCookidoo({
      api: (req) => {
        const path = new URL(req.url).pathname;
        void req.text().then((t) => bodies.push({ method: req.method, path, body: t ? JSON.parse(t) : undefined }));
        if (req.method === "POST") return Response.json({ recipeId: "new-1" });
        if (req.method === "GET") return Response.json({ meta: { recipeLimit: 300 }, items: [{ recipeId: "a", modifiedAt: "2026-11-29T00:00:00Z", recipeContent: { name: "Fava" } }] });
        return new Response(null, { status: 204 });
      },
    });
    const client = new CookidooClient(cfg);
    expect(await client.createRecipe("Fava")).toBe("new-1");
    await client.patchRecipe("new-1", {
      ingredients: ["2 Zwiebeln"],
      steps: [{ text: "2 Zwiebeln schneiden", annotations: [{ type: "INGREDIENT", data: { description: "2 Zwiebeln" }, position: { offset: 0, length: 10 } }] }],
      tools: ["TM7"],
      yield: { value: 4, unitText: "portion" },
    });
    const list = await client.listRecipes();
    await new Promise((r) => setTimeout(r, 0));

    expect(bodies[0]).toMatchObject({ method: "POST", path: "/created-recipes/de-DE", body: { recipeName: "Fava" } });
    expect(bodies[1]).toMatchObject({
      method: "PATCH",
      path: "/created-recipes/de-DE/new-1",
      body: {
        ingredients: [{ type: "INGREDIENT", text: "2 Zwiebeln" }],
        instructions: [{ type: "STEP", text: "2 Zwiebeln schneiden" }],
        tools: ["TM7"],
        yield: { value: 4, unitText: "portion" },
      },
    });
    expect(list).toEqual({ limit: 300, items: [{ id: "a", name: "Fava", modifiedAt: "2026-11-29T00:00:00Z", url: "https://cookidoo.de/created-recipes/de-DE/a" }] });
  });

  it("sends reads with the full-view Accept header", async () => {
    const fake = fakeCookidoo();
    await new CookidooClient(cfg).getRecipe("r1");
    const apiCall = fake.fetchMock.mock.calls.find(([u]) => String(u).startsWith("https://cookidoo.de/"));
    expect(new Headers(apiCall?.[1]?.headers).get("accept")).toBe("application/vnd.vorwerk.customer-recipe.full+json");
  });

  it("marks text-moderation rejections", async () => {
    fakeCookidoo({ api: () => Response.json({ message: "Submission failed, the content has not passed text moderation" }, { status: 422 }) });
    const err = await new CookidooClient(cfg).patchRecipe("r1", { hints: "x" }).catch((e: unknown) => e);
    expect(err).toMatchObject({ moderated: true, status: 422 });
    expect((err as Error).message).toContain("text moderation");
  });

  it("only deleteRecipe deletes, and it deletes one recipe by id", async () => {
    const names = Object.getOwnPropertyNames(CookidooClient.prototype);
    expect(names.filter((n) => /delete|remove/i.test(n))).toEqual(["deleteRecipe"]);
    const fake = fakeCookidoo({ api: () => new Response(null, { status: 204 }) });
    const client = new CookidooClient(cfg);
    await client.createRecipe("x").catch(() => undefined);
    await client.getRecipe("r1").catch(() => undefined);
    await client.listRecipes().catch(() => undefined);
    await client.patchRecipe("r1", { hints: "x" });
    const methods = () => fake.fetchMock.mock.calls.map(([input, init]) => new Request(input as string, init as RequestInit)).filter((r) => r.url.startsWith("https://cookidoo.de/")).map((r) => r.method);
    expect(methods()).not.toContain("DELETE");
    await client.deleteRecipe("r1");
    const deletes = fake.fetchMock.mock.calls.map(([input, init]) => new Request(input as string, init as RequestInit)).filter((r) => r.method === "DELETE");
    expect(deletes.map((r) => r.url)).toEqual(["https://cookidoo.de/created-recipes/de-DE/r1"]);
  });
});

describe("image upload", () => {
  const signed = (req: Request) =>
    new URL(req.url).pathname.endsWith("/image/signature") ? Response.json({ signature: "sig-1" }) : Response.json({ recipeId: "r1", recipeContent: { name: "Test" }, items: [] });

  it("signs with Cookidoo, uploads to Cloudinary and returns the image path", async () => {
    const seen: { signature?: unknown; form?: Record<string, string> } = {};
    fakeCookidoo({
      api: async (req) => {
        if (new URL(req.url).pathname === "/created-recipes/de-DE/image/signature") seen.signature = await req.json();
        return signed(req);
      },
      cloudinary: async (req) => {
        const form = await req.formData();
        seen.form = Object.fromEntries([...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : `file:${v.type}:${v.size}`]));
        return Response.json({ public_id: "prod/img/customer-recipe/abc123", format: "jpg" });
      },
    });
    const client = new CookidooClient(cfg);
    const path = await client.uploadImage(new Uint8Array([1, 2, 3]), "image/jpeg");
    expect(path).toBe("prod/img/customer-recipe/abc123.jpg");
    expect(seen.signature).toEqual({ timestamp: expect.any(Number), source: "uw" });
    expect(seen.form).toMatchObject({
      api_key: "993585863591145",
      upload_preset: "prod-customer-recipe-signed",
      source: "uw",
      signature: "sig-1",
      timestamp: String((seen.signature as { timestamp: number }).timestamp),
      file: "file:image/jpeg:3",
    });
  });

  it("names the stage when signing or uploading fails", async () => {
    fakeCookidoo({ api: () => new Response("nope", { status: 403 }) });
    await expect(new CookidooClient(cfg).uploadImage(new Uint8Array([1]), "image/png")).rejects.toMatchObject({ stage: "image-signature", status: 403 });

    fakeCookidoo({ api: signed, cloudinary: () => new Response("bad file", { status: 400 }) });
    await expect(new CookidooClient(cfg).uploadImage(new Uint8Array([1]), "image/png")).rejects.toMatchObject({ stage: "image-upload", status: 400 });

    fakeCookidoo({ api: signed, cloudinary: () => Response.json({ public_id: "../evil", format: "svg" }) });
    await expect(new CookidooClient(cfg).uploadImage(new Uint8Array([1]), "image/png")).rejects.toThrow(/unexpected path/);
  });

  it("sends the image path with isImageOwnedByUser on PATCH", async () => {
    let body: unknown;
    fakeCookidoo({
      api: async (req) => {
        if (req.method === "PATCH") body = await req.json();
        return Response.json({});
      },
    });
    await new CookidooClient(cfg).patchRecipe("r1", { image: "prod/img/customer-recipe/abc123.jpg" });
    expect(body).toEqual({ image: "prod/img/customer-recipe/abc123.jpg", isImageOwnedByUser: true });
  });
});

describe("recipe paths", () => {
  it("never builds a request outside created-recipes", async () => {
    const fake = fakeCookidoo();
    const client = new CookidooClient(cfg);
    for (const id of ["../../organize/de-DE/api/custom-list/abc", "..", "a%2Fb", "r1?x=1"]) {
      await expect(client.deleteRecipe(id)).rejects.toThrow(/Not a recipe id/);
      await expect(client.getRecipe(id)).rejects.toThrow(/Not a recipe id/);
      await expect(client.patchRecipe(id, { hints: "x" })).rejects.toThrow(/Not a recipe id/);
    }
    expect(fake.calls.api).toBe(0);
    expect(client.recipeUrl("01M8MB4S19KVM19CN44Y6EMQYH")).toBe("https://cookidoo.de/created-recipes/de-DE/01M8MB4S19KVM19CN44Y6EMQYH");
  });
});

describe("timeouts", () => {
  it("gives every outside call a timeout signal", async () => {
    const fake = fakeCookidoo({
      api: (req) => (new URL(req.url).pathname.endsWith("/image/signature") ? Response.json({ signature: "s" }) : Response.json({ recipeId: "r1", recipeContent: { name: "Test" }, items: [] })),
      cloudinary: () => Response.json({ public_id: "prod/img/customer-recipe/abc", format: "jpg" }),
    });
    const client = new CookidooClient(cfg);
    await client.getRecipe("r1");
    await client.uploadImage(new Uint8Array([1]), "image/jpeg");
    const inits = fake.fetchMock.mock.calls.map(([, init]) => init as RequestInit | undefined);
    expect(inits.length).toBeGreaterThan(5);
    expect(inits.every((init) => init?.signal instanceof AbortSignal)).toBe(true);
  });

  it("reports a timeout as a CookidooError naming the call", async () => {
    fakeCookidoo({ api: () => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); } });
    const err = await new CookidooClient(cfg).getRecipe("r1").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CookidooError);
    expect(err).toMatchObject({ stage: "api", status: 0 });
    expect((err as Error).message).toMatch(/GET created-recipes\/de-DE\/r1 did not answer within 20 s/);
  });
});

describe("answers that are not what was asked for", () => {
  it("fails loudly instead of reading them as empty", async () => {
    fakeCookidoo({ api: () => new Response("<html>Just a moment…</html>", { status: 200, headers: { "content-type": "text/html" } }) });
    await expect(new CookidooClient(cfg).listRecipes()).rejects.toThrow(/something other than JSON/);

    fakeCookidoo({ api: () => new Response(null, { status: 302, headers: { location: "https://cookidoo.de/profile/de-DE/login" } }) });
    await expect(new CookidooClient(cfg).getRecipe("r1")).rejects.toThrow(/failed \(302\)/);

    fakeCookidoo({ api: () => Response.json({ meta: {} }) });
    await expect(new CookidooClient(cfg).listRecipes()).rejects.toThrow(/without an items list/);

    fakeCookidoo({ api: () => Response.json({ error: "x" }) });
    await expect(new CookidooClient(cfg).getRecipe("r1")).rejects.toThrow(/without recipe content/);
  });

  it("still accepts an empty 204 answer to a PATCH", async () => {
    fakeCookidoo({ api: () => new Response(null, { status: 204 }) });
    await expect(new CookidooClient(cfg).patchRecipe("r1", { hints: "x" })).resolves.toBeUndefined();
  });
});

describe("failed delete", () => {
  it("throws with the status when Cookidoo refuses the DELETE", async () => {
    fakeCookidoo({ api: (req) => (req.method === "DELETE" ? new Response("forbidden", { status: 403 }) : Response.json({})) });
    await expect(new CookidooClient(cfg).deleteRecipe("r1")).rejects.toMatchObject({ stage: "api", status: 403 });
  });
});

describe("scan fixes 2026-12-01", () => {
  it("keeps the tokens and sends no password when the refresh fails with a 5xx", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const fake = fakeCookidoo({ refreshStatus: 503 });
    const client = new CookidooClient(cfg);
    await client.getRecipe("r1");
    vi.setSystemTime(Date.now() + 43200_000);
    await expect(client.getRecipe("r1")).rejects.toMatchObject({ stage: "refresh", status: 503 });
    expect(fake.calls.credentials).toBe(1);
  });

  it("names the stage when the token answer is not JSON", async () => {
    fakeCookidoo({ tokenBody: "<html>Just a moment…</html>" });
    await expect(new CookidooClient(cfg).getRecipe("r1")).rejects.toMatchObject({ stage: "token", message: expect.stringContaining("something other than JSON") });
  });

  it("reports a body that times out as a CookidooError of its stage", async () => {
    // The headers came back; the body read then hits the timeout, as fetch reports it.
    const timeout = Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    vi.stubGlobal("fetch", async () => new Response(new ReadableStream({ start: (c) => c.error(timeout) }), { status: 200 }));
    await expect(fetchText("https://cookidoo.de/x", {}, 20_000, "api", "GET x")).rejects.toMatchObject({ stage: "api", status: 0, message: "GET x did not answer within 20 s" });
  });

  it("treats a non-JSON 2xx to PATCH and DELETE as done", async () => {
    fakeCookidoo({ api: () => new Response("OK", { status: 200 }) });
    const client = new CookidooClient(cfg);
    await expect(client.patchRecipe("r1", { hints: "x" })).resolves.toBeUndefined();
    await expect(client.deleteRecipe("r1")).resolves.toBeUndefined();
  });

  it("lists recipes even when one id is not a recipe id", async () => {
    fakeCookidoo({ api: () => Response.json({ items: [{ recipeId: "ok1", recipeContent: { name: "A" } }, { recipeId: "bad/id", recipeContent: { name: "B" } }] }) });
    const { items } = await new CookidooClient(cfg).listRecipes();
    expect(items.map((i) => i.url)).toEqual(["https://cookidoo.de/created-recipes/de-DE/ok1", ""]);
  });

  it("keeps the login stage when the login fails during an image upload", async () => {
    fakeCookidoo({ credentialsAccepted: false });
    await expect(new CookidooClient(cfg).uploadImage(new Uint8Array(4), "image/jpeg")).rejects.toMatchObject({ stage: "credentials" });
  });
});
