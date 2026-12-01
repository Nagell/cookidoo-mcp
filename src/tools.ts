// The MCP tools. All validation happens before any Cookidoo call.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { RECIPE_ID, YIELD_UNITS } from "./constants/cookidoo.js";
import { DEVICES } from "./constants/devices.js";
import { MODE_NAMES } from "./constants/modes.js";
import type { RecipeStore } from "./cookidoo/client.js";
import { CookidooError } from "./cookidoo/errors.js";
import type { PatchFields, Recipe } from "./cookidoo/types.js";
import { findImages, type Lookup } from "./services/images.js";
import { applyUpdate, deleteConfirmed, planCreate, planUpdate, RecipeNotFilledError, saveCreate, type CreatePlan } from "./services/recipes.js";
import { GERMAN, type Labels } from "./i18n/index.js";
import { RateLimitError, ValidationError } from "./domain/errors.js";
import { stepToParts, type StepInput } from "./domain/recipe-builder.js";

export interface ToolContext {
  store: RecipeStore;
  // Throws when the caller is over the rate limit.
  checkRate: () => void;
  // Label language for mode labels and setting words; default German.
  labels?: Labels;
  // DNS lookup for image downloads; tests replace it.
  lookup?: Lookup;
}

export function guide(labels: Labels): string {
  const e = labels.examples;
  return `TM7 conventions:
- One setting per action. Write the label text yourself; the server attaches the setting to that text. Labels follow the Cookidoo editor: ${e.labels}.
- Reverse and soft stirring are set with "reverse": true and "speed": "soft"; those fields drive the machine. The server then fills in the Thermomix symbols in the label: write ${e.reverse} or leave the word out; for soft write ${e.soft} or leave it out. A label that says reverse or soft without the matching field returns a warning. Stored as ${e.stored}.
- Use reverse for stirring without chopping.
- Ingredient chips must match an ingredient line exactly (${e.chip}). To show shorter text in the step, add "text": ${e.chipShort}.
- Keep steps short: one cooking action (setting or mode) per step. Adding ingredients and then one action (${e.oneAction}) is fine; put the next action (e.g. cooking after mixing) in its own step. More than one action per step returns a warning.
- Dishes with several parts: disambiguate repeated ingredients ${e.parts}.
- Put the source and image credit into hints.
- Manual settings: temperatures 37, 40–120 in 5° steps, 98; speeds "soft", 0.5–10 in 0.5 steps, above 6 only without heat; at most 99 minutes.
- Modes: send {"mode": {...}}; the server writes the label. dough (time_s ≤ 20 min), turbo (time_s 0.5/1/2, pulses 1–9), browning (140–160 °C, power gentle/intense, ≤ 30 min), steaming (speed soft–5, accessory varoma/basket/both, ≤ 99 min), blend (speed 6–8, 10 s–5 min), warm_up (temp 37–90, speed soft/1/2), rice_cooker. Use browning for 140–160 °C and steaming for the Varoma.
- Devices: tools defaults to ["TM7"]. Browning and steaming need TM7 only. TM6/TM5-only recipes may use manual "temp": "varoma".`;
}

const setting = z
  .object({
    time_s: z.number().int().positive().optional().describe("Duration in seconds; omit only for a setting without a time (the editor allows that)"),
    temp: z.union([z.number(), z.string()]).optional().describe('Temperature in °C, or "varoma" (TM6/TM5 only); omit for no heat'),
    speed: z.string().describe('"soft" or "0.5" … "10"'),
    reverse: z.boolean().optional().describe("Reverse rotation (stir without chopping)"),
    text: z.string().describe('Label shown in the step, e.g. "3 Sek./Stufe 5"'),
  })
  .strict();

const mode = z
  .object({
    name: z.enum(MODE_NAMES),
    time_s: z.number().positive().optional().describe("Duration in seconds (turbo: 0.5, 1 or 2)"),
    temp: z.number().optional().describe("browning: 140–160; warm_up: 37–90"),
    speed: z.string().optional().describe('steaming: "soft", 0.5–5; blend: 6–8; warm_up: "soft", 1, 2'),
    reverse: z.boolean().optional().describe("steaming only"),
    power: z.enum(["gentle", "intense"]).optional().describe("browning only, required"),
    pulses: z.number().int().optional().describe("turbo only, 1–9"),
    accessory: z.enum(["varoma", "basket", "both"]).optional().describe("steaming only, default varoma"),
  })
  .strict();

const part = z.union([
  z.object({ text: z.string() }).strict(),
  z
    .object({
      ingredient: z.string().describe("Exact ingredient line"),
      text: z.string().optional().describe('Chip text shown in the step, e.g. "Zwiebeln"; default: the ingredient line'),
    })
    .strict(),
  z.object({ setting }).strict(),
  z.object({ mode }).strict(),
]);

const step = z.object({ parts: z.array(part).min(1) }).strict();

const recipeId = z.string().regex(RECIPE_ID, "a recipe id from create_recipe, get_recipe or list_recipes");

const metadata = {
  prep_time_s: z.number().int().nonnegative().optional().describe("Preparation time in seconds; send together with total_time_s"),
  total_time_s: z.number().int().nonnegative().optional().describe("Total time in seconds; send together with prep_time_s"),
  yield: z
    .object({
      // The editor saves decimals (e.g. 2.75 cups); allow up to two.
      value: z
        .number()
        .positive()
        .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-9, "at most two decimals"),
      unit: z.enum(YIELD_UNITS).default("portion"),
    })
    .strict()
    .optional()
    .describe('Servings, e.g. {"value": 4, "unit": "portion"}'),
  hints: z.array(z.string()).optional().describe("Tips; put the source and image credit here"),
  image: z
    .union([
      z.string().min(1),
      z
        .object({
          url: z.string().min(1),
          title: z.string().optional(),
          creator: z.string().optional(),
          license: z.string().min(1),
          license_version: z.string().optional(),
          license_url: z.string().optional(),
          source: z.string().optional(),
        })
        .strict(),
    ])
    .optional()
    .describe("Recipe image: an https URL, base64 JPEG/PNG data, a find_image result (its credit goes into the hints), or the image get_recipe returned. Cropped to a centred square."),
  tools: z
    .array(z.enum(DEVICES))
    .min(1)
    .optional()
    .describe('Thermomix devices the recipe is for, e.g. ["TM7"] or ["TM7", "TM6"]; default ["TM7"] on create'),
};

const createSchema = z
  .object({
    name: z.string().min(1),
    ingredients: z.array(z.string().min(1)).min(1),
    steps: z.array(step).min(1),
    ...metadata,
  })
  .strict();

const updateSchema = z
  .object({
    id: recipeId,
    ingredients: z.array(z.string().min(1)).min(1).optional().describe("Send together with steps"),
    steps: z.array(step).min(1).optional().describe("Send together with ingredients"),
    ...metadata,
  })
  .strict();


function presentRecipe(recipe: Recipe, url: string) {
  return {
    id: recipe.id,
    url,
    name: recipe.name,
    ingredients: recipe.ingredients,
    steps: recipe.hasAnnotations ? recipe.steps.map(stepToParts) : recipe.steps.map((s) => ({ parts: [{ text: s.text }] })),
    ...(recipe.hasAnnotations ? {} : { note: "Cookidoo returned plain step text without settings or chips." }),
    tools: recipe.tools,
    prep_time_s: recipe.prepTime,
    total_time_s: recipe.totalTime,
    yield: recipe.yield ? { value: recipe.yield.value, unit: recipe.yield.unitText } : undefined,
    hints: recipe.hints ? recipe.hints.split("\n") : undefined,
    ...(recipe.image ? { image: recipe.image } : {}),
  };
}

function ok(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function fail(message: string, extra: Record<string, unknown> = {}) {
  return { isError: true, content: [{ type: "text" as const, text: JSON.stringify({ error: message, ...extra }, null, 2) }] };
}

function describeError(e: unknown): string {
  if (e instanceof ValidationError) return e.message;
  if (e instanceof CookidooError) {
    if (e.moderated) return e.message;
    if (e.stage === "image-signature" || e.stage === "image-upload") return `Image upload failed at stage "${e.stage}" (${e.status}): ${e.message}`;
    return e.stage === "api" ? `Cookidoo request failed (${e.status}): ${e.message}` : `Cookidoo login failed at stage "${e.stage}" (${e.status}): ${e.message}`;
  }
  if (e instanceof RateLimitError) return e.message;
  return "Unexpected error";
}

// For image steps: also passes on plain errors (download timeouts, Openverse failures).
function reason(e: unknown): string {
  if (e instanceof ValidationError || e instanceof CookidooError || e instanceof RateLimitError) return describeError(e);
  return e instanceof Error ? e.message : String(e);
}

export function registerTools(server: McpServer, ctx: ToolContext): void {
  const { store } = ctx;
  const labels = ctx.labels ?? GERMAN;

  server.registerTool(
    "create_recipe",
    {
      title: "Create a Thermomix TM7 recipe",
      description: `Create a Created Recipe in the user's Cookidoo account for the TM7, with guided-cooking settings and ingredient chips. Returns id, url and warnings. Do not retry after an error: if the error contains an id, fix it with update_recipe; after a timeout, call list_recipes first to see whether the recipe already exists.\n\n${guide(labels)}`,
      inputSchema: createSchema,
    },
    async (input) => {
      const create = { ...input, steps: input.steps as StepInput[] };
      let plan: CreatePlan;
      try {
        ctx.checkRate();
        plan = planCreate(create, labels);
      } catch (e) {
        return fail(describeError(e));
      }
      try {
        return ok(await saveCreate(store, create, plan, { labels, lookup: ctx.lookup, explain: reason }));
      } catch (e) {
        if (e instanceof RecipeNotFilledError) {
          return fail(`${describeError(e.cause)}. The recipe was created but not filled in; fix it with update_recipe or delete it on the website.`, { id: e.id, url: e.url });
        }
        return fail(describeError(e));
      }
    },
  );

  server.registerTool(
    "update_recipe",
    {
      title: "Update a Thermomix recipe",
      description: `Replace content of an existing Created Recipe. Ingredients and steps must be sent together. Tools, times (prep_time_s with total_time_s), yield and hints can be sent alone. The recipe cannot be renamed.\n\n${guide(labels)}`,
      inputSchema: updateSchema,
    },
    async (input) => {
      let plan: { fields: PatchFields; warnings: string[] };
      try {
        ctx.checkRate();
        plan = await planUpdate(store, input.id, { ...input, steps: input.steps as StepInput[] | undefined }, { labels, lookup: ctx.lookup });
      } catch (e) {
        return fail(reason(e), e instanceof ValidationError ? {} : { id: input.id });
      }
      try {
        const recipe = await applyUpdate(store, input.id, plan.fields);
        return ok({ ...presentRecipe(recipe, store.recipeUrl(input.id)), warnings: plan.warnings });
      } catch (e) {
        return fail(describeError(e), { id: input.id });
      }
    },
  );

  server.registerTool(
    "get_recipe",
    {
      title: "Read a Thermomix recipe",
      description: "Read one Created Recipe: name, ingredients, steps as parts (text, ingredient chips, settings), tools, times, yield and hints. The steps can be edited and sent back with update_recipe.",
      inputSchema: z.object({ id: recipeId }).strict(),
    },
    async ({ id }) => {
      try {
        ctx.checkRate();
        return ok(presentRecipe(await store.getRecipe(id), store.recipeUrl(id)));
      } catch (e) {
        return fail(describeError(e), { id });
      }
    },
  );

  server.registerTool(
    "list_recipes",
    {
      title: "List Thermomix recipes",
      description: "List the user's Created Recipes (id, name, last change, url) and the account's recipe limit.",
      inputSchema: z.object({}).strict(),
    },
    async () => {
      try {
        ctx.checkRate();
        const { items, limit } = await store.listRecipes();
        return ok({ count: items.length, limit, recipes: items });
      } catch (e) {
        return fail(describeError(e));
      }
    },
  );

  server.registerTool(
    "find_image",
    {
      title: "Find a recipe photo",
      description:
        "Search openly licensed photos (Openverse: CC0, public domain, CC BY, CC BY-SA; non-commercial licenses only with allow_nc). Returns up to 5 results with license, creator and source. Pick the best match and pass it unchanged as `image` to create_recipe or update_recipe; the credit line is added to the hints automatically. Tell the user whose photo it is.",
      inputSchema: z.object({ query: z.string().min(1).describe("What the dish looks like, e.g. 'lentil soup'"), allow_nc: z.boolean().optional() }).strict(),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ query, allow_nc }) => {
      try {
        ctx.checkRate();
        return ok({ results: await findImages(query, allow_nc) });
      } catch (e) {
        return fail(reason(e));
      }
    },
  );

  server.registerTool(
    "delete_recipe",
    {
      title: "Delete a Thermomix recipe",
      description:
        "Permanently delete ONE Created Recipe. Ask the user to confirm first, naming the recipe. confirm_name must equal the recipe's exact name (read it with get_recipe or list_recipes); otherwise nothing is deleted. No bulk delete.",
      inputSchema: z.object({ id: recipeId, confirm_name: z.string().min(1).describe("The recipe's exact current name") }).strict(),
      annotations: { destructiveHint: true, idempotentHint: false },
    },
    async ({ id, confirm_name }) => {
      try {
        ctx.checkRate();
        const { deleted, name } = await deleteConfirmed(store, id, confirm_name);
        if (!deleted) return fail(`Nothing deleted: confirm_name does not match the recipe's name "${name}"`, { id, name });
        return ok({ deleted: id, name });
      } catch (e) {
        return fail(describeError(e), { id });
      }
    },
  );
}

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
