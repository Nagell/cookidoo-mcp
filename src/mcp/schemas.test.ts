import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { buildSteps, type StepInput } from "../domain/recipe-builder.js";
import { createSchema, updateSchema } from "./schemas.js";

type Input = z.input<typeof createSchema>;

const line = "500 g Wasser";
const recipe = (change: Partial<Input> = {}): Input => ({ name: "Suppe", ingredients: [line], steps: [{ parts: [{ ingredient: line }, { text: " kochen." }] }], ...change });
const many = <T>(count: number, value: T): T[] => Array<T>(count).fill(value);
const label = (text: string, speed = "1"): Input => recipe({ steps: [{ parts: [{ setting: { time_s: 60, speed, text } }] }] });

describe("recipe limits", () => {
  it("leave room for far more than a real recipe", () => {
    const big = recipe({
      name: "x".repeat(250),
      ingredients: many(150, "x".repeat(400)),
      steps: many(100, { parts: many(40, { text: "x".repeat(50) }) }),
      hints: many(50, "x".repeat(2_000)),
    });
    expect(createSchema.safeParse(big).success).toBe(true);
    expect(createSchema.safeParse(recipe({ steps: [{ parts: [{ text: "x".repeat(4_000) }] }] })).success).toBe(true);
  });

  it.each<[string, Partial<Input>]>([
    ["the name", { name: "x".repeat(20_000) }],
    ["the number of ingredients", { ingredients: many(20_000, line) }],
    ["an ingredient line", { ingredients: ["x".repeat(100_000)] }],
    ["the number of steps", { steps: many(20_000, { parts: [{ text: "x" }] }) }],
    ["the number of parts", { steps: [{ parts: many(20_000, { text: "x" }) }] }],
    ["a step text", { steps: [{ parts: [{ text: "x".repeat(100_000) }] }] }],
    ["a chip", { steps: [{ parts: [{ ingredient: "x".repeat(100_000) }] }] }],
    ["a chip text", { steps: [{ parts: [{ ingredient: line, text: "x".repeat(100_000) }] }] }],
    ["a label", label("x".repeat(100_000))],
    ["a speed", label("x", "1".repeat(100_000))],
    ["the number of hints", { hints: many(20_000, "x") }],
    ["a hint", { hints: ["x".repeat(200_000)] }],
  ])("refuse input that is no recipe: %s", (_name, change) => {
    expect(createSchema.safeParse(recipe(change)).success).toBe(false);
    const { name: _unused, ...fields } = change;
    if (Object.keys(fields).length > 0) expect(updateSchema.safeParse({ id: "01ABCDEFGHJKMNPQRSTVWXYZ00", ...fields }).success).toBe(false);
  });

  it("keep the search for the closest ingredient short, even at the limit", () => {
    const { ingredients } = createSchema.parse(recipe({ ingredients: many(200, "ab".repeat(250)) }));
    const steps: StepInput[] = [{ parts: [{ ingredient: "ba".repeat(100) }] }];
    const start = performance.now();
    expect(() => buildSteps(steps, ingredients)).toThrow(/closest is/);
    expect(performance.now() - start).toBeLessThan(1_000);
  });
});
