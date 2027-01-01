import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CookidooError } from "../cookidoo/errors.js";
import { ENGLISH, GERMAN } from "../i18n/index.js";
import { RateLimitError } from "../domain/errors.js";
import { createRateLimiter } from "../http/middleware.js";
import { guide } from "./guide.js";
import { registerTools } from "./server.js";
import { fakeStore } from "../../test/support/fake-store.js";

const accountLink = async () => "https://mcp.example.test/account/#t=ticket";

async function connect(store = fakeStore().store, checkRate: () => void = () => {}) {
  const server = new McpServer({ name: "test", version: "0" });
  registerTools(server, { store, checkRate, accountLink });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

async function call(client: Client, name: string, args: Record<string, unknown>) {
  const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ type: string; text: string }> };
  const text = res.content[0]?.text ?? "";
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    body = { raw: text };
  }
  return { isError: res.isError === true, body, text };
}

const recipe = {
  name: "Zwiebelsuppe",
  ingredients: ["2 Zwiebeln, halbiert", "500 g Wasser"],
  steps: [
    { parts: [{ ingredient: "2 Zwiebeln, halbiert" }, { text: " in den Mixtopf geben und " }, { setting: { time_s: 3, speed: "5", text: "3 Sek./Stufe 5" } }, { text: " zerkleinern." }] },
    { parts: [{ ingredient: "500 g Wasser" }, { text: " zugeben und " }, { setting: { time_s: 600, temp: 100, speed: "1", reverse: true, text: "10 Min./100°C//Stufe 1" } }, { text: " garen." }] },
  ],
};

afterEach(() => {
  vi.useRealTimers();
});

describe("tool set", () => {
  it("exposes the tools with TM7 guidance", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["account_settings", "create_recipe", "delete_recipe", "find_image", "get_recipe", "list_recipes", "update_recipe"]);
    expect(tools.find((t) => t.name === "delete_recipe")!.annotations).toMatchObject({ destructiveHint: true });
    const create = tools.find((t) => t.name === "create_recipe")!;
    for (const phrase of ["One setting per action", "match an ingredient line exactly", "reverse for stirring", "", "Do not retry", "list_recipes", "source and image credit", "für die Glasur"]) {
      expect(create.description).toContain(phrase);
    }
  });
});

describe("account_settings", () => {
  it("returns the link and says how to treat it", async () => {
    const fake = fakeStore();
    const res = await call(await connect(fake.store), "account_settings", {});
    expect(res.body).toEqual({ url: await accountLink(), note: expect.stringMatching(/once.*15 minutes.*not be shared/) });
    expect(fake.calls).toEqual([]);
  });
});

describe("create_recipe", () => {
  it("creates, fills in with TM7 and metadata, reads back and returns id, url and warnings", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    const res = await call(client, "create_recipe", { ...recipe, prep_time_s: 600, total_time_s: 1800, yield: { value: 2, unit: "portion" }, hints: ["Quelle: https://example.com", "Bild: CC BY 4.0"] });
    expect(res.isError).toBe(false);
    expect(res.body).toMatchObject({ id: "r1", url: "https://cookidoo.de/created-recipes/de-DE/r1", steps: 2, warnings: [] });
    const patch = fake.calls.find((c) => c.op === "patch")!.fields!;
    expect(patch).toMatchObject({
      ingredients: recipe.ingredients,
      tools: ["TM7"],
      prepTime: 600,
      cookTime: 1200,
      totalTime: 1800,
      yield: { value: 2, unitText: "portion" },
      hints: "Quelle: https://example.com\nBild: CC BY 4.0",
    });
    expect(patch.steps?.[1]?.annotations[1]).toMatchObject({ type: "TTS", data: { time: 600, speed: "1", direction: "CCW", temperature: { value: "100", unit: "C" } } });
    expect(fake.calls.map((c) => c.op)).toEqual(["create", "patch", "get"]);
  });

  it("validates before any Cookidoo call", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    const bad = await call(client, "create_recipe", { ...recipe, steps: [{ parts: [{ ingredient: "3 Zwiebeln" }] }] });
    expect(bad.isError).toBe(true);
    expect(bad.body.error).toContain("closest is");
    const times = await call(client, "create_recipe", { ...recipe, prep_time_s: 900, total_time_s: 600 });
    expect(times.body.error).toContain("must not exceed");
    const half = await call(client, "create_recipe", { ...recipe, prep_time_s: 600 });
    expect(half.body.error).toContain("sent together");
    const varoma = await call(client, "create_recipe", { ...recipe, steps: [{ parts: [{ setting: { time_s: 60, temp: "varoma", speed: "1", text: "1 Min./Varoma/Stufe 1" } }] }] });
    expect(varoma.body.error).toContain("not available on the TM7");
    expect(fake.calls).toEqual([]);
  });

  it("accepts a decimal yield like the editor (2.75 cups)", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    const res = await call(client, "create_recipe", { ...recipe, yield: { value: 2.75, unit: "cup" } });
    expect(res.isError).toBeFalsy();
    expect(fake.calls.find((c) => c.op === "patch")?.fields).toMatchObject({ yield: { value: 2.75, unitText: "cup" } });
  });

  it("sends tools TM7 by default, the chosen devices otherwise, and rejects unknown devices", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    await call(client, "create_recipe", recipe);
    const patches = () => fake.calls.filter((c) => c.op === "patch");
    expect(patches()[0]?.fields).toMatchObject({ tools: ["TM7"] });
    await call(client, "create_recipe", { ...recipe, tools: ["TM7", "TM6", "TM7"] });
    expect(patches()[1]?.fields).toMatchObject({ tools: ["TM7", "TM6"] });
    const before = fake.calls.length;
    expect((await call(client, "create_recipe", { ...recipe, tools: ["TM8"] })).isError).toBe(true);
    expect((await call(client, "update_recipe", { id: "r1", tools: ["tm7"] })).isError).toBe(true);
    expect(fake.calls.length).toBe(before);
  });

  it("rejects a yield that is not positive or has more than two decimals (schema)", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    expect((await call(client, "create_recipe", { ...recipe, yield: { value: 2, unit: "bowls" } })).isError).toBe(true);
    for (const value of [0, -1, 2.755]) {
      const res = await call(client, "create_recipe", { ...recipe, yield: { value } });
      expect(res.isError).toBe(true);
    }
    expect(fake.calls).toEqual([]);
  });

  it("returns warnings for labels that do not mention the values", async () => {
    const client = await connect();
    const res = await call(client, "create_recipe", { ...recipe, steps: [{ parts: [{ setting: { time_s: 3, speed: "5", text: "kurz zerkleinern" } }] }] });
    expect(res.isError).toBe(false);
    expect(res.body.warnings).toHaveLength(2);
  });

  it("includes the created id and url when filling in fails", async () => {
    const fake = fakeStore({ failPatch: new CookidooError("api", 422, "Cookidoo rejected the text: it has not passed text moderation", undefined, true) });
    const client = await connect(fake.store);
    const res = await call(client, "create_recipe", recipe);
    expect(res.isError).toBe(true);
    expect(res.body).toMatchObject({ id: "r1", url: "https://cookidoo.de/created-recipes/de-DE/r1" });
    expect(String(res.body.error)).toContain("text moderation");
  });
});

describe("update_recipe", () => {
  async function withRecipe() {
    const fake = fakeStore();
    const client = await connect(fake.store);
    await call(client, "create_recipe", recipe);
    fake.calls.length = 0;
    return { fake, client };
  }

  it("replaces ingredients and steps together and returns the read-back recipe", async () => {
    const { fake, client } = await withRecipe();
    const res = await call(client, "update_recipe", { id: "r1", ingredients: recipe.ingredients, steps: recipe.steps.slice(0, 1) });
    expect(res.isError).toBe(false);
    expect((res.body.steps as unknown[]).length).toBe(1);
    // The stored devices are read first, to check the steps against them.
    expect(fake.calls.map((c) => c.op)).toEqual(["get", "patch", "get"]);
  });

  it("refuses steps without ingredients and ingredients without steps", async () => {
    const { fake, client } = await withRecipe();
    expect((await call(client, "update_recipe", { id: "r1", steps: recipe.steps })).body.error).toContain("sent together");
    expect((await call(client, "update_recipe", { id: "r1", ingredients: recipe.ingredients })).body.error).toContain("sent together");
    expect(fake.calls).toEqual([]);
  });

  it("patches metadata alone", async () => {
    const { fake, client } = await withRecipe();
    await call(client, "update_recipe", { id: "r1", hints: ["Quelle: x"], yield: { value: 6 } });
    expect(fake.calls.filter((c) => c.op === "patch")[0]?.fields).toEqual({ hints: "Quelle: x", yield: { value: 6, unitText: "portion" } });
    await call(client, "update_recipe", { id: "r1", tools: ["TM7"] });
    // A device change reads the stored steps first to check them against the new devices.
    expect(fake.calls.filter((c) => c.op === "patch").at(-1)?.fields).toEqual({ tools: ["TM7"] });
  });

  it("rejects a rename and an empty update", async () => {
    const { fake, client } = await withRecipe();
    expect((await call(client, "update_recipe", { id: "r1", name: "Neu" })).isError).toBe(true);
    expect((await call(client, "update_recipe", { id: "r1" })).body.error).toContain("Nothing to update");
    expect(fake.calls).toEqual([]);
  });
});

describe("get_recipe and list_recipes", () => {
  it("returns steps as parts that round-trip into update_recipe", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    await call(client, "create_recipe", { ...recipe, yield: { value: 2 } });
    const got = await call(client, "get_recipe", { id: "r1" });
    expect(got.body).toMatchObject({ name: "Zwiebelsuppe", ingredients: recipe.ingredients, steps: recipe.steps, tools: ["TM7"], yield: { value: 2, unit: "portion" } });
    const again = await call(client, "update_recipe", { id: "r1", ingredients: got.body.ingredients, steps: got.body.steps });
    expect(again.isError).toBe(false);
  });

  it("lists recipes with the recipe limit", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    await call(client, "create_recipe", recipe);
    const res = await call(client, "list_recipes", {});
    expect(res.body).toMatchObject({ count: 1, limit: 300, recipes: [{ id: "r1", name: "Zwiebelsuppe" }] });
  });
});

describe("rate limit", () => {
  it("allows 20 calls per user in 10 minutes, then asks to retry later", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const limit = createRateLimiter();
    for (let i = 0; i < 20; i++) limit("me@example.com");
    expect(() => limit("me@example.com")).toThrow(/Try again in \d+ seconds/);
    expect(() => limit("partner@example.com")).not.toThrow();
    vi.setSystemTime(Date.now() + 10 * 60_000 + 1);
    expect(() => limit("me@example.com")).not.toThrow();
  });

  it("turns the limit into a tool error without calling Cookidoo", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store, () => {
      throw new RateLimitError(42);
    });
    const res = await call(client, "list_recipes", {});
    expect(res.isError).toBe(true);
    expect(res.body.error).toContain("Try again in 42 seconds");
    expect(fake.calls).toEqual([]);
  });
});

describe("delete_recipe", () => {
  it("deletes only when confirm_name matches the exact name", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    await call(client, "create_recipe", recipe);
    const wrong = await call(client, "delete_recipe", { id: "r1", confirm_name: "zwiebelsuppe" });
    expect(wrong.isError).toBe(true);
    expect(wrong.body).toMatchObject({ name: "Zwiebelsuppe" });
    expect(fake.calls.some((c) => c.op === "delete")).toBe(false);
    expect(fake.recipes.has("r1")).toBe(true);

    const right = await call(client, "delete_recipe", { id: "r1", confirm_name: "Zwiebelsuppe" });
    expect(right.isError).toBe(false);
    expect(right.body).toEqual({ deleted: "r1", name: "Zwiebelsuppe" });
    expect(fake.recipes.has("r1")).toBe(false);
  });

  it("counts against the rate limit", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store, () => {
      throw new RateLimitError(60);
    });
    const res = await call(client, "delete_recipe", { id: "r1", confirm_name: "x" });
    expect(res.body.error).toContain("Too many tool calls");
    expect(fake.calls).toEqual([]);
  });
});

describe("tool guide language", () => {
  it("shows the label convention of the configured language", async () => {
    const server = new McpServer({ name: "test", version: "0" });
    registerTools(server, { store: fakeStore().store, checkRate: () => {}, accountLink, labels: ENGLISH });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "c", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const create = (await client.listTools()).tools.find((t) => t.name === "create_recipe")!;
    expect(create.description).toContain('"3 sec/speed 5"');
    expect(create.description).not.toContain("Stufe");
    expect(guide(GERMAN)).toContain('"3 Sek./Stufe 5"');
  });
});

describe("recipe ids", () => {
  it("refuses ids that could reach another Cookidoo path, before any call", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    for (const id of ["../../organize/de-DE/api/custom-list/abc", "..", "r1?x=1", "%2e%2e", "a/b"]) {
      expect((await call(client, "get_recipe", { id })).isError).toBe(true);
      expect((await call(client, "delete_recipe", { id, confirm_name: "x" })).isError).toBe(true);
      expect((await call(client, "update_recipe", { id, hints: ["x"] })).isError).toBe(true);
    }
    expect(fake.calls).toEqual([]);
  });
});

describe("update_recipe with new devices only", () => {
  const steaming = { ...recipe, steps: [{ parts: [{ text: "Garen " }, { mode: { name: "steaming", time_s: 600, speed: "1" } }] }] };
  const varoma = { ...recipe, tools: ["TM6"], steps: [{ parts: [{ text: "Garen " }, { setting: { time_s: 600, temp: "varoma", speed: "1", text: "10 Min./Varoma/Stufe 1" } }] }] };

  it("refuses devices the stored steps do not fit, before writing", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    await call(client, "create_recipe", steaming);
    const before = fake.calls.filter((c) => c.op === "patch").length;
    const res = await call(client, "update_recipe", { id: "r1", tools: ["TM6"] });
    expect(res.isError).toBe(true);
    expect(res.body.error).toMatch(/stored steps do not fit TM6.*steaming mode exists only on the TM7/);
    expect(fake.calls.filter((c) => c.op === "patch").length).toBe(before);

    await call(client, "create_recipe", varoma);
    const back = await call(client, "update_recipe", { id: "r2", tools: ["TM7"] });
    expect(back.body.error).toMatch(/manual Varoma is not available on the TM7/);
  });

  it("allows devices the stored steps fit, and recipes without steps", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    await call(client, "create_recipe", recipe);
    expect((await call(client, "update_recipe", { id: "r1", tools: ["TM6", "TM5"] })).isError).toBe(false);
    const id = await fake.store.createRecipe("empty");
    expect((await call(client, "update_recipe", { id, tools: ["TM5"] })).isError).toBe(false);
  });
});

describe("image credit lines", () => {
  it("keeps the stored credit on a hints-only update and when the stored image is sent back", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    await call(client, "create_recipe", recipe);
    fake.recipes.get("r1")!.hints = 'Quelle: Oma\nBild: "Soup" von Bo, CC BY 4.0';

    await call(client, "update_recipe", { id: "r1", hints: ["Quelle: Chefkoch"] });
    expect(fake.recipes.get("r1")!.hints).toBe('Quelle: Chefkoch\nBild: "Soup" von Bo, CC BY 4.0');

    // Sending the image get_recipe returned (a Cookidoo path) is not a new image: the credit stays,
    // with or without new hints.
    await call(client, "update_recipe", { id: "r1", image: "https://ugc.assets.tmecosys.com/image/upload/{transformation}/prod/img/customer-recipe/old.jpg" });
    expect(fake.recipes.get("r1")!.hints).toBe('Quelle: Chefkoch\nBild: "Soup" von Bo, CC BY 4.0');
    await call(client, "update_recipe", { id: "r1", image: "prod/img/customer-recipe/old.jpg", hints: ["Quelle: Oma"] });
    expect(fake.recipes.get("r1")!.hints).toBe('Quelle: Oma\nBild: "Soup" von Bo, CC BY 4.0');
  });
});

describe("tips that only look like credit lines", () => {
  it("lets a hints update remove a user tip that starts with Bild:", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    await call(client, "create_recipe", recipe);
    fake.recipes.get("r1")!.hints = 'Bild: Deko mit Petersilie\nBild: "Soup" von Bo, CC BY 4.0';
    await call(client, "update_recipe", { id: "r1", hints: ["Quelle: Oma"] });
    expect(fake.recipes.get("r1")!.hints).toBe('Quelle: Oma\nBild: "Soup" von Bo, CC BY 4.0');
  });
});

describe("delete_recipe when Cookidoo refuses", () => {
  it("reports the error with the id and keeps the recipe", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    await call(client, "create_recipe", recipe);
    fake.store.deleteRecipe = async () => {
      throw new CookidooError("api", 403, "DELETE created-recipes/de-DE/r1 failed (403)");
    };
    const res = await call(client, "delete_recipe", { id: "r1", confirm_name: "Zwiebelsuppe" });
    expect(res.isError).toBe(true);
    expect(res.body).toMatchObject({ id: "r1", error: expect.stringContaining("(403)") });
    expect(fake.recipes.has("r1")).toBe(true);
  });
});

describe("update_recipe with steps", () => {
  const browning = { parts: [{ text: "Anbraten " }, { mode: { name: "browning", time_s: 300, temp: 160, power: "gentle" } }] };

  it("checks new steps against the stored devices when tools are not sent", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    await call(client, "create_recipe", { ...recipe, tools: ["TM6"] });
    const patches = fake.calls.filter((c) => c.op === "patch").length;
    const res = await call(client, "update_recipe", { id: "r1", ingredients: recipe.ingredients, steps: [browning] });
    expect(res.body.error).toMatch(/browning mode exists only on the TM7/);
    expect(fake.calls.filter((c) => c.op === "patch").length).toBe(patches);
  });

  it("writes the new ingredient list with the new steps", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    await call(client, "create_recipe", recipe);
    const ingredients = ["1 Zwiebel", "300 g Wasser"];
    const steps = [{ parts: [{ ingredient: "1 Zwiebel" }, { text: " schälen." }] }];
    expect((await call(client, "update_recipe", { id: "r1", ingredients, steps })).isError).toBe(false);
    expect(fake.calls.filter((c) => c.op === "patch").at(-1)?.fields).toMatchObject({ ingredients });
    expect(fake.recipes.get("r1")!.ingredients).toEqual(ingredients);
  });
});
