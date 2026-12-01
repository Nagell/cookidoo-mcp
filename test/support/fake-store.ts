import type { RecipeStore } from "../../src/cookidoo/client.js";
import type { PatchFields, Recipe } from "../../src/cookidoo/types.js";

// In-memory stand-in for the Cookidoo client; records every call.
export function fakeStore(opts: { failPatch?: Error } = {}) {
  const recipes = new Map<string, Recipe>();
  const calls: Array<{ op: string; id?: string; fields?: PatchFields; name?: string }> = [];
  let next = 1;

  const store: RecipeStore = {
    recipeUrl: (id) => `https://cookidoo.de/created-recipes/de-DE/${id}`,
    async createRecipe(name) {
      const id = `r${next++}`;
      calls.push({ op: "create", id, name });
      recipes.set(id, { id, name, ingredients: [], steps: [], tools: ["TM6"], yield: { value: 4, unitText: "portion" }, hasAnnotations: true });
      return id;
    },
    async patchRecipe(id, fields) {
      calls.push({ op: "patch", id, fields });
      if (opts.failPatch) throw opts.failPatch;
      const r = recipes.get(id);
      if (!r) throw new Error("not found");
      if (fields.ingredients) r.ingredients = fields.ingredients;
      if (fields.steps) r.steps = fields.steps;
      if (fields.tools) r.tools = fields.tools;
      if (fields.prepTime !== undefined) r.prepTime = fields.prepTime;
      if (fields.cookTime !== undefined) r.cookTime = fields.cookTime;
      if (fields.totalTime !== undefined) r.totalTime = fields.totalTime;
      if (fields.yield) r.yield = fields.yield;
      if (fields.hints !== undefined) r.hints = fields.hints;
      if (fields.image !== undefined) r.image = `https://ugc.assets.tmecosys.com/image/upload/{transformation}/${fields.image}`;
    },
    async getRecipe(id) {
      calls.push({ op: "get", id });
      const r = recipes.get(id);
      if (!r) throw new Error("not found");
      return structuredClone(r);
    },
    async uploadImage(bytes) {
      calls.push({ op: "upload", name: String(bytes.byteLength) });
      return `prod/img/customer-recipe/fake${next++}.jpg`;
    },
    async deleteRecipe(id) {
      calls.push({ op: "delete", id });
      if (!recipes.delete(id)) throw new Error("not found");
    },
    async listRecipes() {
      calls.push({ op: "list" });
      return { limit: 300, items: [...recipes.values()].map((r) => ({ id: r.id, name: r.name, url: `https://cookidoo.de/created-recipes/de-DE/${r.id}` })) };
    },
  };
  return { store, recipes, calls };
}
