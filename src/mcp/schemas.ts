// Input schemas of the recipe tools. The domain checks the values; these check the shape.

import { z } from "zod";
import { RECIPE_ID, YIELD_UNITS } from "../constants/cookidoo.js";
import { DEVICES } from "../constants/devices.js";
import { MODE_NAMES } from "../constants/modes.js";

// Far above any real recipe. Without them, one request could keep the instance busy for seconds
// (for example the search for the closest of 20,000 ingredient lines).
const MAX_INGREDIENTS = 200;
const MAX_STEPS = 200;
const MAX_PARTS = 100;
const MAX_HINTS = 200;
// A name, ingredient line, chip or label.
const line = z.string().max(500);
// Free text of a step, or one tip.
const text = z.string().max(5_000);
// A number or word, such as "0.5" or "varoma".
const value = z.string().max(20);

const setting = z
  .object({
    time_s: z.number().int().positive().optional().describe("Duration in seconds; omit only for a setting without a time (the editor allows that)"),
    temp: z.union([z.number(), value]).optional().describe('Temperature in °C, or "varoma" (TM6/TM5 only); omit for no heat'),
    speed: value.describe('"soft" or "0.5" … "10"'),
    reverse: z.boolean().optional().describe("Reverse rotation (stir without chopping)"),
    text: line.describe('Label shown in the step, e.g. "3 Sek./Stufe 5"'),
  })
  .strict();

const mode = z
  .object({
    name: z.enum(MODE_NAMES),
    time_s: z.number().positive().optional().describe("Duration in seconds (turbo: 0.5, 1 or 2)"),
    temp: z.number().optional().describe("browning: 140–160; warm_up: 37–90"),
    speed: value.optional().describe('steaming: "soft", 0.5–5; blend: 6–8; warm_up: "soft", 1, 2'),
    reverse: z.boolean().optional().describe("steaming only"),
    power: z.enum(["gentle", "intense"]).optional().describe("browning only, required"),
    pulses: z.number().int().optional().describe("turbo only, 1–9"),
    accessory: z.enum(["varoma", "basket", "both"]).optional().describe("steaming only, default varoma"),
  })
  .strict();

const part = z.union([
  z.object({ text }).strict(),
  z
    .object({
      ingredient: line.describe("Exact ingredient line"),
      text: line.optional().describe('Chip text shown in the step, e.g. "Zwiebeln"; default: the ingredient line'),
    })
    .strict(),
  z.object({ setting }).strict(),
  z.object({ mode }).strict(),
]);

const step = z.object({ parts: z.array(part).min(1).max(MAX_PARTS) }).strict();

export const recipeId = z.string().regex(RECIPE_ID, "a recipe id from create_recipe, get_recipe or list_recipes");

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
  hints: z.array(text).max(MAX_HINTS).optional().describe("Tips; put the source and image credit here"),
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
    .describe("Recipe image: an https URL, base64 JPEG/PNG/WebP data, a find_image result (its credit goes into the hints), or the image get_recipe returned. Cropped to a centred square."),
  tools: z
    .array(z.enum(DEVICES))
    .min(1)
    .optional()
    .describe('Thermomix devices the recipe is for, e.g. ["TM7"] or ["TM7", "TM6"]; default ["TM7"] on create'),
};

export const createSchema = z
  .object({
    name: line.min(1),
    ingredients: z.array(line.min(1)).min(1).max(MAX_INGREDIENTS),
    steps: z.array(step).min(1).max(MAX_STEPS),
    ...metadata,
  })
  .strict();

export const updateSchema = z
  .object({
    id: recipeId,
    ingredients: z.array(line.min(1)).min(1).max(MAX_INGREDIENTS).optional().describe("Send together with steps"),
    steps: z.array(step).min(1).max(MAX_STEPS).optional().describe("Send together with ingredients"),
    ...metadata,
  })
  .strict();

