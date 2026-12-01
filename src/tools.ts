// The MCP tools. All validation happens before any Cookidoo call.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { CookidooError, RECIPE_ID, type CookidooClient, type PatchFields, type Recipe, type RecipeStep } from "./cookidoo.js";
import { cookidooImagePath, creditLine, cropSquare, decodeBase64Image, downloadImage, findImages, type FoundImage, type Lookup } from "./images.js";
import { GERMAN, type Labels } from "./labels.js";
import { MODE_NAMES, modeFromAnnotation } from "./modes.js";
import { buildSteps, ValidationError, type StepInput, type StepPart } from "./recipe-builder.js";

export type RecipeStore = Pick<CookidooClient, "createRecipe" | "patchRecipe" | "getRecipe" | "listRecipes" | "recipeUrl" | "deleteRecipe" | "uploadImage">;

export interface ToolContext {
  store: RecipeStore;
  // Throws when the caller is over the rate limit.
  checkRate: () => void;
  // Label language for mode labels and setting words; default German.
  labels?: Labels;
  // DNS lookup for image downloads; tests replace it.
  lookup?: Lookup;
}

// Label examples in the configured language (as the Cookidoo editor writes them).
const EXAMPLES = {
  de: {
    labels: '"3 Sek./Stufe 5", "5 Min./120°C/Stufe 1"',
    reverse: '"15 Min./100°C/Linkslauf/Stufe 1"',
    soft: '"Stufe soft" ("sanft")',
    stored: '"15 Min./100°C/\uE003/Stufe 1" and "…/Stufe \uE002"',
    chip: '"2 Zwiebeln, halbiert"',
    chipShort: '{"ingredient": "2 Zwiebeln, halbiert", "text": "Zwiebeln"}',
    oneAction: '"… in den Mixtopf geben und 3 Sek./Stufe 5 zerkleinern"',
    parts: '("100 g Butter, für den Teig" / "50 g Butter, für die Glasur") and name the part in the step text ("Für die Glasur: …")',
  },
  en: {
    labels: '"3 sec/speed 5", "5 min/120°C/speed 1"',
    reverse: '"15 min/100°C/reverse/speed 1"',
    soft: '"speed soft" ("gentle")',
    stored: '"15 min/100°C/\uE003/speed 1" and "…/speed \uE002"',
    chip: '"2 onions, halved"',
    chipShort: '{"ingredient": "2 onions, halved", "text": "onions"}',
    oneAction: '"… place in the mixing bowl and chop 3 sec/speed 5"',
    parts: '("100 g butter, for the dough" / "50 g butter, for the glaze") and name the part in the step text ("For the glaze: …")',
  },
} as const;

export function guide(labels: Labels): string {
  const e = EXAMPLES[labels.lang];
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

// Devices the Cookidoo editor offers under "Geräte und Zubehör".
const DEVICES = ["TM7", "TM6", "TM5"] as const;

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
      // Units the Cookidoo editor offers (Flasche, Tasse, Glas, Gramm, Becher, Liter, Unze, Portion, Stück, Scheibe).
      unit: z.enum(["bottle", "cup", "glass", "gram", "jar", "litre", "ounce", "portion", "piece", "slice"]).default("portion"),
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

type Metadata = Pick<z.infer<typeof createSchema>, "prep_time_s" | "total_time_s" | "yield" | "hints" | "tools">;
type ImageInput = NonNullable<z.infer<typeof createSchema>["image"]>;

function metadataFields(m: Metadata): PatchFields {
  const fields: PatchFields = {};
  if ((m.prep_time_s === undefined) !== (m.total_time_s === undefined)) throw new ValidationError("prep_time_s and total_time_s must be sent together");
  if (m.prep_time_s !== undefined && m.total_time_s !== undefined) {
    if (m.prep_time_s > m.total_time_s) throw new ValidationError("prep_time_s must not exceed total_time_s");
    fields.prepTime = m.prep_time_s;
    fields.cookTime = m.total_time_s - m.prep_time_s;
    fields.totalTime = m.total_time_s;
  }
  if (m.tools) fields.tools = [...new Set(m.tools)];
  if (m.yield) fields.yield = { value: m.yield.value, unitText: m.yield.unit };
  if (m.hints) fields.hints = m.hints.join("\n");
  return fields;
}

// Inverse of buildSteps, so Claude can read a recipe and send it back edited.
export function stepToParts(step: RecipeStep): { parts: StepPart[]; other_annotations?: unknown[] } {
  const parts: StepPart[] = [];
  const other: unknown[] = [];
  let cursor = 0;
  for (const a of [...step.annotations].sort((x, y) => x.position.offset - y.position.offset)) {
    const { offset, length } = a.position;
    const mode = a.type === "MODE" ? modeFromAnnotation(a.name, a.data) : undefined;
    if (offset < cursor || (a.type !== "INGREDIENT" && a.type !== "TTS" && !mode)) {
      other.push(a);
      continue;
    }
    if (offset > cursor) parts.push({ text: step.text.slice(cursor, offset) });
    const covered = step.text.slice(offset, offset + length);
    const data = a.data ?? {};
    if (mode) {
      parts.push({ mode });
    } else if (a.type === "INGREDIENT") {
      const ingredient = String(data.description ?? covered);
      parts.push(covered === ingredient ? { ingredient } : { ingredient, text: covered });
    } else {
      const value = (data.temperature as { value?: unknown } | undefined)?.value;
      const temp = value === "varoma" ? "varoma" : value === undefined ? undefined : Number(value);
      parts.push({
        setting: {
          ...(data.time !== undefined ? { time_s: Number(data.time) } : {}),
          speed: String(data.speed),
          ...(temp === "varoma" || (temp !== undefined && Number.isFinite(temp)) ? { temp } : {}),
          ...(data.direction === "CCW" ? { reverse: true } : {}),
          text: covered,
        },
      });
    }
    cursor = offset + length;
  }
  if (cursor < step.text.length) parts.push({ text: step.text.slice(cursor) });
  return other.length ? { parts, other_annotations: other } : { parts };
}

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

export class RateLimitError extends Error {
  constructor(retryAfterSeconds: number) {
    super(`Too many tool calls. Try again in ${retryAfterSeconds} seconds.`);
    this.name = "RateLimitError";
  }
}

export function registerTools(server: McpServer, ctx: ToolContext): void {
  const { store } = ctx;
  const labels = ctx.labels ?? GERMAN;

  // Image path to PATCH plus the credit line its license needs.
  async function prepareImage(image: ImageInput): Promise<{ path: string; credit?: string }> {
    if (typeof image === "object") {
      const bytes = await downloadImage(image.url, ctx.lookup);
      return { path: await store.uploadImage(await cropSquare(bytes), "image/jpeg"), credit: creditLine(image as FoundImage, labels) };
    }
    const existing = cookidooImagePath(image);
    if (existing) return { path: existing };
    const bytes = /^https?:\/\//i.test(image) ? await downloadImage(image, ctx.lookup) : decodeBase64Image(image);
    return { path: await store.uploadImage(await cropSquare(bytes), "image/jpeg") };
  }

  // Credit lines written by creditLine(), in either label language.
  const isCreditLine = (line: string) => /^(Bild|Image): /.test(line);
  const withCredit = (hints: string[], credit?: string) => (credit && !hints.includes(credit) ? [...hints, credit] : hints).join("\n");

  server.registerTool(
    "create_recipe",
    {
      title: "Create a Thermomix TM7 recipe",
      description: `Create a Created Recipe in the user's Cookidoo account for the TM7, with guided-cooking settings and ingredient chips. Returns id, url and warnings. Do not retry after an error: if the error contains an id, fix it with update_recipe; after a timeout, call list_recipes first to see whether the recipe already exists.\n\n${guide(labels)}`,
      inputSchema: createSchema,
    },
    async (input) => {
      let built;
      let meta: PatchFields;
      try {
        ctx.checkRate();
        meta = metadataFields(input);
        built = buildSteps(input.steps as StepInput[], input.ingredients, { labels, tools: input.tools ?? ["TM7"] });
      } catch (e) {
        return fail(describeError(e));
      }
      let id: string;
      try {
        id = await store.createRecipe(input.name);
      } catch (e) {
        return fail(describeError(e));
      }
      const url = store.recipeUrl(id);
      try {
        await store.patchRecipe(id, { ingredients: input.ingredients, steps: built.steps, ...meta, tools: meta.tools ?? ["TM7"] });
        const warnings = [...built.warnings];
        // The recipe exists now; an image that fails only costs a warning.
        if (input.image) {
          try {
            const { path, credit } = await prepareImage(input.image);
            await store.patchRecipe(id, { image: path, ...(credit ? { hints: withCredit(input.hints ?? [], credit) } : {}) });
          } catch (e) {
            warnings.push(`The image was not set: ${reason(e)}. Try again with update_recipe and another image.`);
          }
        }
        const recipe = await store.getRecipe(id);
        if (recipe.steps.length !== built.steps.length) warnings.push(`Sent ${built.steps.length} steps but read back ${recipe.steps.length}`);
        return ok({ id, url, steps: recipe.steps.length, warnings });
      } catch (e) {
        return fail(`${describeError(e)}. The recipe was created but not filled in; fix it with update_recipe or delete it on the website.`, { id, url });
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
      let fields: PatchFields;
      let warnings: string[] = [];
      try {
        ctx.checkRate();
        if ((input.ingredients === undefined) !== (input.steps === undefined)) throw new ValidationError("ingredients and steps must be sent together");
        fields = metadataFields(input);
        if (input.ingredients && input.steps) {
          // Steps are checked against the devices the recipe is for: the new ones, or the stored ones.
          const tools = input.tools ?? (await store.getRecipe(input.id)).tools;
          const built = buildSteps(input.steps as StepInput[], input.ingredients, { labels, tools });
          fields.ingredients = input.ingredients;
          fields.steps = built.steps;
          warnings = built.warnings;
        } else if (input.tools) {
          // New devices, old steps: the stored steps must still be valid on the new devices
          // (e.g. no browning on a TM6, no manual Varoma on a TM7). The editor rewrites steps
          // on a device switch; here the caller has to send fitting steps instead.
          const stored = await store.getRecipe(input.id);
          if (stored.steps.length > 0) try {
            buildSteps(stored.steps.map((step) => ({ parts: stepToParts(step).parts })), stored.ingredients, { labels, tools: input.tools });
          } catch (e) {
            if (!(e instanceof ValidationError)) throw e;
            throw new ValidationError(`The stored steps do not fit ${input.tools.join(", ")}: ${e.message}. Send ingredients and steps that fit, together with tools.`);
          }
        }
        if (input.image) {
          // A new image replaces the old image's credit line (or removes it when the new one needs none).
          const { path, credit } = await prepareImage(input.image);
          fields.image = path;
          const hints = input.hints ?? (await store.getRecipe(input.id)).hints?.split("\n") ?? [];
          if (credit || hints.some(isCreditLine)) fields.hints = withCredit(hints.filter((line) => !isCreditLine(line)), credit);
        } else if (input.hints) {
          // Same image, new tips: keep the stored image credit, a license may require it.
          const stored = (await store.getRecipe(input.id)).hints?.split("\n").filter(isCreditLine) ?? [];
          fields.hints = [...input.hints, ...stored.filter((line) => !input.hints!.includes(line))].join("\n");
        }
        if (Object.keys(fields).length === 0) throw new ValidationError("Nothing to update");
      } catch (e) {
        return fail(reason(e), e instanceof ValidationError ? {} : { id: input.id });
      }
      try {
        await store.patchRecipe(input.id, fields);
        const recipe = await store.getRecipe(input.id);
        return ok({ ...presentRecipe(recipe, store.recipeUrl(input.id)), warnings });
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
        const recipe = await store.getRecipe(id);
        if (recipe.name !== confirm_name) {
          return fail(`Nothing deleted: confirm_name does not match the recipe's name "${recipe.name}"`, { id, name: recipe.name });
        }
        await store.deleteRecipe(id);
        return ok({ deleted: id, name: recipe.name });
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
