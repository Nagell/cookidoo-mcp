// Cookidoo client: authenticated requests to the Created Recipes API and the image upload.

import type { CookidooConfig } from "../config/env.js";
import {
  API_TIMEOUT_MS,
  FULL_VIEW_ACCEPT,
  IMAGE_PATH,
  IMAGE_UPLOAD_API_KEY,
  IMAGE_UPLOAD_PRESET,
  IMAGE_UPLOAD_URL,
  RECIPE_ID,
  UPLOAD_TIMEOUT_MS,
} from "../constants/cookidoo.js";
import { CookidooError, fetchText, parseJson } from "./errors.js";
import { asRecord, normalizeRecipe, snippet, toPatchBody } from "./normalize.js";
import { EnvSession, type AccessTokenSource } from "./session.js";
import type { SiteAddress } from "./sites.js";
import type { PatchFields, Recipe, RecipeSummary } from "./types.js";

// Created Recipes API of one Cookidoo account on one site.
export class CookidooClient {
  private readonly site: Pick<SiteAddress, "host" | "locale">;
  private readonly tokens: AccessTokenSource;

  // With only a config, the client logs in with the account from the environment variables.
  constructor(cfg: CookidooConfig);
  constructor(site: Pick<SiteAddress, "host" | "locale">, tokens: AccessTokenSource);
  constructor(from: CookidooConfig | Pick<SiteAddress, "host" | "locale">, tokens?: AccessTokenSource) {
    this.site = { host: "host" in from ? from.host : `cookidoo.${from.country}`, locale: from.locale };
    this.tokens = tokens ?? new EnvSession(from as CookidooConfig);
  }

  get baseUrl(): string {
    return `https://${this.site.host}`;
  }

  recipeUrl(id: string): string {
    return `${this.baseUrl}/${this.recipePath(id)}`;
  }

  // Path of one recipe. Refuses ids that could leave created-recipes ("..", "/", "%", "?"):
  // Cookidoo ids look like 01M8MB4S19KVM19CN44Y6EMQYH.
  private recipePath(id: string): string {
    if (!RECIPE_ID.test(id)) throw new CookidooError("api", 0, `Not a recipe id: ${JSON.stringify(id.slice(0, 40))}`);
    return `created-recipes/${this.site.locale}/${encodeURIComponent(id)}`;
  }

  // POST a blank Created Recipe and return its id.
  async createRecipe(name: string): Promise<string> {
    const { data } = await this.request("POST", `created-recipes/${this.site.locale}`, { body: { recipeName: name } });
    const id = asRecord(data)?.recipeId;
    if (typeof id !== "string" || !id) throw new CookidooError("api", 200, "Create returned no recipeId");
    return id;
  }

  async patchRecipe(id: string, fields: PatchFields): Promise<void> {
    await this.request("PATCH", this.recipePath(id), { body: toPatchBody(fields) });
  }

  // Upload a JPEG/PNG and return its Cookidoo image path (prod/img/customer-recipe/<id>.jpg).
  // The upload alone does not attach it; PATCH the path as `image`.
  async uploadImage(bytes: Uint8Array<ArrayBuffer>, contentType: string): Promise<string> {
    const timestamp = Math.floor(Date.now() / 1000);
    let signature: unknown;
    try {
      const { data } = await this.request("POST", `created-recipes/${this.site.locale}/image/signature`, { body: { timestamp, source: "uw" } });
      signature = asRecord(data)?.signature;
    } catch (e) {
      // Only an API answer is a signing failure; a login failure keeps its own stage.
      if (e instanceof CookidooError && e.stage === "api") throw new CookidooError("image-signature", e.status, `Cookidoo did not sign the image upload: ${e.message}`, e.body);
      throw e;
    }
    if (typeof signature !== "string") throw new CookidooError("image-signature", 200, "Cookidoo returned no image upload signature");

    const form = new FormData();
    form.set("api_key", IMAGE_UPLOAD_API_KEY);
    form.set("timestamp", String(timestamp));
    form.set("source", "uw");
    form.set("upload_preset", IMAGE_UPLOAD_PRESET);
    form.set("file", new Blob([bytes], { type: contentType }), "image");
    form.set("signature", signature);
    const { res, text } = await fetchText(IMAGE_UPLOAD_URL, { method: "POST", body: form }, UPLOAD_TIMEOUT_MS, "image-upload", "The image upload");
    if (!res.ok) throw new CookidooError("image-upload", res.status, `The image upload was rejected (${res.status})`, snippet(text));
    let uploaded: Record<string, unknown> | undefined;
    try {
      uploaded = asRecord(JSON.parse(text));
    } catch {
      // handled below
    }
    const path = `${String(uploaded?.public_id ?? "")}.${String(uploaded?.format ?? "")}`;
    if (!IMAGE_PATH.test(path)) throw new CookidooError("image-upload", res.status, `The image upload returned an unexpected path: ${path}`);
    return path;
  }

  // Deletes exactly one Created Recipe. The tool confirms the name first.
  async deleteRecipe(id: string): Promise<void> {
    await this.request("DELETE", this.recipePath(id));
  }

  async getRecipe(id: string): Promise<Recipe> {
    const { data } = await this.request("GET", this.recipePath(id), { accept: FULL_VIEW_ACCEPT });
    const body = asRecord(data);
    if (!body || !(asRecord(body.recipeContent) || "instructions" in body || "recipeInstructions" in body)) {
      throw new CookidooError("api", 200, `The recipe ${id} came back without recipe content`);
    }
    return normalizeRecipe(data, id);
  }

  async listRecipes(): Promise<{ items: RecipeSummary[]; limit?: number }> {
    const { data } = await this.request("GET", `created-recipes/${this.site.locale}`, { accept: FULL_VIEW_ACCEPT });
    const body = asRecord(data);
    if (!Array.isArray(body?.items)) throw new CookidooError("api", 200, "The recipe list came back without an items list");
    const items = body.items;
    const limit = asRecord(body?.meta)?.recipeLimit;
    return {
      items: items.map((raw) => {
        const r = asRecord(raw) ?? {};
        const id = String(r.recipeId ?? "");
        // An id that is not a recipe id gets no link instead of failing the whole list.
        return { id, name: String(asRecord(r.recipeContent)?.name ?? ""), modifiedAt: typeof r.modifiedAt === "string" ? r.modifiedAt : undefined, url: RECIPE_ID.test(id) ? this.recipeUrl(id) : "" };
      }),
      limit: typeof limit === "number" ? limit : undefined,
    };
  }

  // Authenticated JSON request against https://<site host>/<path>.
  // DELETE is used only by deleteRecipe, which deletes one recipe by id.
  private async request(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, opts: { body?: unknown; accept?: string } = {}): Promise<{ status: number; data: unknown }> {
    const token = await this.tokens.accessToken();
    let { res, text } = await this.send(method, path, opts, token);
    // The cached token can be rejected before it expires (a login elsewhere, say): renew once and resend.
    if (res.status === 401) {
      ({ res, text } = await this.send(method, path, opts, await this.tokens.accessToken(token)));
    }
    if (!res.ok) {
      // Cookidoo reports failed text moderation only in the error body text.
      const moderated = /moderation/i.test(text);
      throw new CookidooError(
        "api",
        res.status,
        moderated ? "Cookidoo rejected the text: it has not passed text moderation" : `${method} ${path} failed (${res.status})`,
        snippet(text),
        moderated,
      );
    }
    // A 2xx that is not JSON (a login or challenge page, say) must not read as "nothing there" when
    // we read data (GET, POST). PATCH and DELETE need no body: their 2xx means the change was made.
    if (!text || method === "PATCH" || method === "DELETE") return { status: res.status, data: undefined };
    return { status: res.status, data: parseJson(text, res.status, "api", `${method} ${path}`) };
  }

  private send(method: string, path: string, opts: { body?: unknown; accept?: string }, token: string): Promise<{ res: Response; text: string }> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: opts.accept ?? "application/json",
    };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    const url = `${this.baseUrl}/${path.replace(/^\//, "")}`;
    const body = opts.body === undefined ? undefined : JSON.stringify(opts.body);
    // No silent redirects: a redirect to a login page would otherwise come back as a 200 page.
    return fetchText(url, { method, headers, body, redirect: "manual" }, API_TIMEOUT_MS, "api", `${method} ${path}`);
  }
}

export type RecipeStore = Pick<CookidooClient, "createRecipe" | "patchRecipe" | "getRecipe" | "listRecipes" | "recipeUrl" | "deleteRecipe" | "uploadImage">;
