import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTools } from "../server.js";
import { fakeStore } from "../../../test/support/fake-store.js";

const publicDns = async () => ["93.184.216.34"];

const png = async (width: number, height: number) => new Uint8Array(await sharp({ create: { width, height, channels: 3, background: "#c84" } }).png().toBuffer());

function stubFetch(handler: (url: URL, init?: RequestInit) => Response | Promise<Response>) {
  const mock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => handler(new URL(input instanceof Request ? input.url : input), init));
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("image on the tools", () => {
  const recipe = { name: "Suppe", ingredients: ["500 g Wasser"], steps: [{ parts: [{ ingredient: "500 g Wasser" }, { text: " kochen." }] }] };

  async function connect(store = fakeStore().store) {
    const server = new McpServer({ name: "test", version: "0" });
    registerTools(server, { store, checkRate: () => {}, accountLink: async () => "", lookup: publicDns });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "c", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    return client;
  }
  const call = async (client: Client, name: string, args: Record<string, unknown>) => {
    const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ text: string }> };
    return { isError: res.isError === true, body: JSON.parse(res.content[0]!.text) as Record<string, unknown> };
  };

  it("create_recipe uploads a find_image result and adds its credit to the hints", async () => {
    const body = await png(400, 300);
    stubFetch(() => new Response(body, { headers: { "content-type": "image/png" } }));
    const fake = fakeStore();
    const client = await connect(fake.store);
    const image = { url: "https://img.example/soup.png", title: "Soup", creator: "Bo", license: "by", license_version: "4.0" };
    const res = await call(client, "create_recipe", { ...recipe, hints: ["Quelle: Oma"], image });
    expect(res.isError).toBe(false);
    expect(res.body.warnings).toEqual([]);
    const patches = fake.calls.filter((c) => c.op === "patch");
    expect(patches[1]!.fields).toEqual({ image: "prod/img/customer-recipe/fake2.jpg", hints: 'Quelle: Oma\nBild: "Soup" von Bo, CC BY 4.0' });
    expect(fake.calls.some((c) => c.op === "upload")).toBe(true);
  });

  it("a failing image after create is only a warning", async () => {
    stubFetch(() => new Response("nope", { status: 404 }));
    const fake = fakeStore();
    const client = await connect(fake.store);
    const res = await call(client, "create_recipe", { ...recipe, image: "https://img.example/missing.png" });
    expect(res.isError).toBe(false);
    expect(res.body.warnings).toEqual([expect.stringContaining("The image was not set: Image download failed (404)")]);
  });

  it("update_recipe reuses the image get_recipe returned, without uploading", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    await call(client, "create_recipe", recipe);
    const res = await call(client, "update_recipe", { id: "r1", image: "https://ugc.assets.tmecosys.com/image/upload/{transformation}/prod/img/customer-recipe/keep.jpg" });
    expect(res.isError).toBe(false);
    expect(fake.calls.filter((c) => c.op === "patch").at(-1)!.fields).toEqual({ image: "prod/img/customer-recipe/keep.jpg" });
    expect(fake.calls.some((c) => c.op === "upload")).toBe(false);
    expect(res.body.image).toContain("keep.jpg");
  });

  it("update_recipe with a newly uploaded image replaces the old credit line", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    await call(client, "create_recipe", recipe);
    fake.recipes.get("r1")!.hints = 'Quelle: Oma\nBild: Deko mit Petersilie\nBild: "Soup" von Bo, CC BY 4.0';
    const base64 = Buffer.from(await png(50, 50)).toString("base64");
    const res = await call(client, "update_recipe", { id: "r1", image: base64 });
    expect(res.isError).toBe(false);
    expect(fake.recipes.get("r1")!.hints).toBe("Quelle: Oma\nBild: Deko mit Petersilie");
  });

  it("update_recipe with a bad image fails before any change", async () => {
    const fake = fakeStore();
    const client = await connect(fake.store);
    const res = await call(client, "update_recipe", { id: "r1", image: "not an image!" });
    expect(res.isError).toBe(true);
    expect(fake.calls).toEqual([]);
  });
});
