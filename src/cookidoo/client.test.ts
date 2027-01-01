import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeCookidoo } from "../../test/support/fake-cookidoo.js";
import { testClient } from "../../test/support/test-client.js";
import { CookidooClient } from "./client.js";
import { CookidooError, fetchText } from "./errors.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("authentication", () => {
  it("sends the token of its source and nothing else", async () => {
    const fake = fakeCookidoo();
    await testClient().getRecipe("r1");
    const apiCall = fake.fetchMock.mock.calls.find(([u]) => String(u).startsWith("https://cookidoo.de/"));
    expect(new Headers(apiCall?.[1]?.headers).get("authorization")).toBe("Bearer access-1");
    expect(fake.fetchMock.mock.calls).toHaveLength(1);
  });

  it("asks for another token after a 401 and retries the call once", async () => {
    const fake = fakeCookidoo({ api: () => new Response("expired", { status: 401 }) });
    await expect(testClient().getRecipe("r1")).rejects.toMatchObject({ stage: "api", status: 401 });
    const sent = fake.fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get("authorization"));
    expect(sent).toEqual(["Bearer access-1", "Bearer access-2"]);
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
    const client = testClient();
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
    await testClient().getRecipe("r1");
    const apiCall = fake.fetchMock.mock.calls.find(([u]) => String(u).startsWith("https://cookidoo.de/"));
    expect(new Headers(apiCall?.[1]?.headers).get("accept")).toBe("application/vnd.vorwerk.customer-recipe.full+json");
  });

  it("marks text-moderation rejections", async () => {
    fakeCookidoo({ api: () => Response.json({ message: "Submission failed, the content has not passed text moderation" }, { status: 422 }) });
    const err = await testClient().patchRecipe("r1", { hints: "x" }).catch((e: unknown) => e);
    expect(err).toMatchObject({ moderated: true, status: 422 });
    expect((err as Error).message).toContain("text moderation");
  });

  it("only deleteRecipe deletes, and it deletes one recipe by id", async () => {
    const names = Object.getOwnPropertyNames(CookidooClient.prototype);
    expect(names.filter((n) => /delete|remove/i.test(n))).toEqual(["deleteRecipe"]);
    const fake = fakeCookidoo({ api: () => new Response(null, { status: 204 }) });
    const client = testClient();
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
    const client = testClient();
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
    await expect(testClient().uploadImage(new Uint8Array([1]), "image/png")).rejects.toMatchObject({ stage: "image-signature", status: 403 });

    fakeCookidoo({ api: signed, cloudinary: () => new Response("bad file", { status: 400 }) });
    await expect(testClient().uploadImage(new Uint8Array([1]), "image/png")).rejects.toMatchObject({ stage: "image-upload", status: 400 });

    fakeCookidoo({ api: signed, cloudinary: () => Response.json({ public_id: "../evil", format: "svg" }) });
    await expect(testClient().uploadImage(new Uint8Array([1]), "image/png")).rejects.toThrow(/unexpected path/);
  });

  it("sends the image path with isImageOwnedByUser on PATCH", async () => {
    let body: unknown;
    fakeCookidoo({
      api: async (req) => {
        if (req.method === "PATCH") body = await req.json();
        return Response.json({});
      },
    });
    await testClient().patchRecipe("r1", { image: "prod/img/customer-recipe/abc123.jpg" });
    expect(body).toEqual({ image: "prod/img/customer-recipe/abc123.jpg", isImageOwnedByUser: true });
  });
});

describe("recipe paths", () => {
  it("never builds a request outside created-recipes", async () => {
    const fake = fakeCookidoo();
    const client = testClient();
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
    const client = testClient();
    await client.getRecipe("r1");
    await client.uploadImage(new Uint8Array([1]), "image/jpeg");
    const inits = fake.fetchMock.mock.calls.map(([, init]) => init as RequestInit | undefined);
    expect(inits).toHaveLength(3);
    expect(inits.every((init) => init?.signal instanceof AbortSignal)).toBe(true);
  });

  it("reports a timeout as a CookidooError naming the call", async () => {
    fakeCookidoo({ api: () => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); } });
    const err = await testClient().getRecipe("r1").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CookidooError);
    expect(err).toMatchObject({ stage: "api", status: 0 });
    expect((err as Error).message).toMatch(/GET created-recipes\/de-DE\/r1 did not answer within 20 s/);
  });
});

describe("answers that are not what was asked for", () => {
  it("fails loudly instead of reading them as empty", async () => {
    fakeCookidoo({ api: () => new Response("<html>Just a moment…</html>", { status: 200, headers: { "content-type": "text/html" } }) });
    await expect(testClient().listRecipes()).rejects.toThrow(/something other than JSON/);

    fakeCookidoo({ api: () => new Response(null, { status: 302, headers: { location: "https://cookidoo.de/profile/de-DE/login" } }) });
    await expect(testClient().getRecipe("r1")).rejects.toThrow(/failed \(302\)/);

    fakeCookidoo({ api: () => Response.json({ meta: {} }) });
    await expect(testClient().listRecipes()).rejects.toThrow(/without an items list/);

    fakeCookidoo({ api: () => Response.json({ error: "x" }) });
    await expect(testClient().getRecipe("r1")).rejects.toThrow(/without recipe content/);
  });

  it("still accepts an empty 204 answer to a PATCH", async () => {
    fakeCookidoo({ api: () => new Response(null, { status: 204 }) });
    await expect(testClient().patchRecipe("r1", { hints: "x" })).resolves.toBeUndefined();
  });
});

describe("failed delete", () => {
  it("throws with the status when Cookidoo refuses the DELETE", async () => {
    fakeCookidoo({ api: (req) => (req.method === "DELETE" ? new Response("forbidden", { status: 403 }) : Response.json({})) });
    await expect(testClient().deleteRecipe("r1")).rejects.toMatchObject({ stage: "api", status: 403 });
  });
});

describe("scan fixes 2026-12-01", () => {
  it("reports a body that times out as a CookidooError of its stage", async () => {
    // The headers came back; the body read then hits the timeout, as fetch reports it.
    const timeout = Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    vi.stubGlobal("fetch", async () => new Response(new ReadableStream({ start: (c) => c.error(timeout) }), { status: 200 }));
    await expect(fetchText("https://cookidoo.de/x", {}, 20_000, "api", "GET x")).rejects.toMatchObject({ stage: "api", status: 0, message: "GET x did not answer within 20 s" });
  });

  it("treats a non-JSON 2xx to PATCH and DELETE as done", async () => {
    fakeCookidoo({ api: () => new Response("OK", { status: 200 }) });
    const client = testClient();
    await expect(client.patchRecipe("r1", { hints: "x" })).resolves.toBeUndefined();
    await expect(client.deleteRecipe("r1")).resolves.toBeUndefined();
  });

  it("lists recipes even when one id is not a recipe id", async () => {
    fakeCookidoo({ api: () => Response.json({ items: [{ recipeId: "ok1", recipeContent: { name: "A" } }, { recipeId: "bad/id", recipeContent: { name: "B" } }] }) });
    const { items } = await testClient().listRecipes();
    expect(items.map((i) => i.url)).toEqual(["https://cookidoo.de/created-recipes/de-DE/ok1", ""]);
  });
});
