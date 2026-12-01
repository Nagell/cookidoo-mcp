import { describe, expect, it } from "vitest";
import { normalizeRecipe } from "./normalize.js";

describe("normalizeRecipe", () => {
  it("reads the full view and turns chip descriptions into strings", () => {
    const recipe = normalizeRecipe(
      {
        recipeId: "r1",
        recipeContent: {
          name: "Fava",
          ingredients: [{ type: "INGREDIENT", text: "2 Zwiebeln, halbiert" }],
          instructions: [
            {
              type: "STEP",
              text: "2 Zwiebeln, halbiert in den Mixtopf geben und 3 Sek./Stufe 5 zerkleinern.",
              annotations: [
                { type: "INGREDIENT", data: { description: { text: "2 Zwiebeln, halbiert", annotations: [] } }, position: { offset: 0, length: 20 } },
                { type: "TTS", data: { time: 3, speed: "5" }, position: { offset: 46, length: 14 } },
              ],
            },
          ],
          tools: ["TM7"],
          yield: { value: 4, unitText: "portion" },
          prepTime: 600,
          totalTime: 1800,
          hints: "Quelle: x",
        },
      },
      "r1",
    );
    expect(recipe.hasAnnotations).toBe(true);
    expect(recipe.ingredients).toEqual(["2 Zwiebeln, halbiert"]);
    expect(recipe.steps[0]?.annotations[0]).toEqual({ type: "INGREDIENT", data: { description: "2 Zwiebeln, halbiert" }, position: { offset: 0, length: 20 } });
    expect(recipe).toMatchObject({ tools: ["TM7"], yield: { value: 4, unitText: "portion" }, prepTime: 600, totalTime: 1800, hints: "Quelle: x" });
  });

  it("reads the flattened website shape without annotations", () => {
    const recipe = normalizeRecipe(
      { recipeId: "r2", recipeContent: { name: "Alt", recipeIngredient: ["300 g Linsen"], recipeInstructions: ["Linsen kochen."], tool: ["TM6"], recipeYield: { value: 2, unitText: "portion" } } },
      "r2",
    );
    expect(recipe).toMatchObject({ ingredients: ["300 g Linsen"], steps: [{ text: "Linsen kochen.", annotations: [] }], tools: ["TM6"], yield: { value: 2 }, hasAnnotations: false });
  });
});
