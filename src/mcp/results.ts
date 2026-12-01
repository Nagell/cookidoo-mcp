// Tool results: the JSON text Claude reads, and the error texts per error kind.

import { CookidooError } from "../cookidoo/errors.js";
import type { Recipe } from "../cookidoo/types.js";
import { RateLimitError, ValidationError } from "../domain/errors.js";
import { stepToParts } from "../domain/recipe-builder.js";

export function presentRecipe(recipe: Recipe, url: string) {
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

export function ok(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

export function fail(message: string, extra: Record<string, unknown> = {}) {
  return { isError: true, content: [{ type: "text" as const, text: JSON.stringify({ error: message, ...extra }, null, 2) }] };
}

export function describeError(e: unknown): string {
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
export function reason(e: unknown): string {
  if (e instanceof ValidationError || e instanceof CookidooError || e instanceof RateLimitError) return describeError(e);
  return e instanceof Error ? e.message : String(e);
}
