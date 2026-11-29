import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toPatchBody, type RecipeAnnotation } from "../src/cookidoo.js";
import { buildSteps, ValidationError, type StepInput, type StepPart } from "../src/recipe-builder.js";

interface FixtureStep {
  type: string;
  text: string;
  annotations: RecipeAnnotation[];
}

const fixture = JSON.parse(readFileSync(new URL("../openspec/changes/add-cookidoo-mcp-server/fixtures/fava-patch-body.json", import.meta.url), "utf8")) as {
  ingredients: Array<{ type: string; text: string }>;
  instructions: FixtureStep[];
};
const ingredients = fixture.ingredients.map((i) => i.text);

// Turn a fixture step back into the parts Claude would send.
function toParts(step: FixtureStep): StepPart[] {
  const parts: StepPart[] = [];
  let cursor = 0;
  for (const a of [...step.annotations].sort((x, y) => x.position.offset - y.position.offset)) {
    if (a.position.offset > cursor) parts.push({ text: step.text.slice(cursor, a.position.offset) });
    const covered = step.text.slice(a.position.offset, a.position.offset + a.position.length);
    if (a.type === "INGREDIENT") {
      parts.push({ ingredient: String(a.data.description) });
    } else {
      const temperature = a.data.temperature as { value: string } | undefined;
      parts.push({
        setting: {
          time_s: Number(a.data.time),
          speed: String(a.data.speed),
          ...(temperature ? { temp: Number(temperature.value) } : {}),
          ...(a.data.direction === "CCW" ? { reverse: true } : {}),
          text: covered,
        },
      });
    }
    cursor = a.position.offset + a.position.length;
  }
  if (cursor < step.text.length) parts.push({ text: step.text.slice(cursor) });
  return parts;
}

const setting = (s: Partial<{ time_s: number; temp: number | string; speed: string; reverse: boolean; text: string }>): StepInput => ({
  parts: [{ text: "Alles " }, { setting: { time_s: 3, speed: "5", text: "3 Sek./Stufe 5", ...s } }, { text: " mixen." }],
});

const expectInvalid = (fn: () => unknown, message: RegExp) => {
  expect(fn).toThrow(ValidationError);
  expect(fn).toThrow(message);
};

describe("golden test", () => {
  it("rebuilds the 8 Fava steps exactly; only step 7 (two actions) warns", () => {
    const steps = fixture.instructions.map((s) => ({ parts: toParts(s) }));
    expect(steps).toHaveLength(8);
    const result = buildSteps(steps, ingredients);
    expect(result.warnings).toEqual([expect.stringMatching(/^Step 7 has 2 cooking actions/)]);
    expect(toPatchBody({ ingredients, steps: result.steps })).toEqual(fixture);
  });

  it("counts offsets in UTF-16 code units (U+E003 reverse marker, °)", () => {
    const { steps } = buildSteps(
      [{ parts: [{ text: "🧅 " }, { ingredient: "2 Zwiebeln, halbiert" }, { text: " " }, { setting: { time_s: 180, temp: 120, speed: "1", reverse: true, text: "3 Min./120°C//Stufe 1" } }] }],
      ingredients,
    );
    const [chip, tts] = steps[0]!.annotations;
    expect(chip!.position).toEqual({ offset: 3, length: 20 });
    expect(tts).toEqual({ type: "TTS", data: { time: 180, speed: "1", temperature: { value: "120", unit: "C" }, direction: "CCW" }, position: { offset: 24, length: 22 } });
  });
});

describe("validation", () => {
  it("rejects a missing or empty setting text", () => {
    expectInvalid(() => buildSteps([setting({ text: "" })], ingredients), /non-empty "text"/);
    expectInvalid(() => buildSteps([setting({ text: "   " })], ingredients), /non-empty "text"/);
  });

  it("names an unknown ingredient and the closest match", () => {
    expectInvalid(() => buildSteps([{ parts: [{ ingredient: "2 Zwiebeln halbiert" }, { text: " schneiden." }] }], ingredients), /closest is "2 Zwiebeln, halbiert"/);
  });

  it("rejects temperatures, speeds and times the editor does not offer", () => {
    expectInvalid(() => buildSteps([setting({ temp: 125 })], ingredients), /125 °C is not allowed/);
    expectInvalid(() => buildSteps([setting({ temp: 130 })], ingredients), /not allowed/);
    expectInvalid(() => buildSteps([setting({ speed: "11" })], ingredients), /speed "11" is not allowed/);
    expectInvalid(() => buildSteps([setting({ speed: "2.3" })], ingredients), /not allowed/);
    expectInvalid(() => buildSteps([setting({ time_s: 0 })], ingredients), /time_s must be a positive/);
    expectInvalid(() => buildSteps([setting({ time_s: 2.5 })], ingredients), /time_s must be a positive/);
  });

  it("accepts the editor's values", () => {
    for (const temp of [37, 40, 98, 100, 120]) expect(() => buildSteps([setting({ temp, speed: "1", text: `3 Sek./${temp}°C/Stufe 1` })], ingredients)).not.toThrow();
    for (const speed of ["soft", "0.5", "6", "10"]) expect(() => buildSteps([setting({ speed })], ingredients)).not.toThrow();
  });

  it("rejects 140–160 °C in a manual setting (Anbraten mode only)", () => {
    expectInvalid(() => buildSteps([setting({ temp: 140 })], ingredients), /Anbraten/);
    expectInvalid(() => buildSteps([setting({ temp: 160 })], ingredients), /not allowed/);
  });

  it("rejects speed > 6 with any temperature, citing the web editor", () => {
    expectInvalid(() => buildSteps([setting({ temp: 120, speed: "7" })], ingredients), /disables speeds above 6 when a temperature is set/);
    expectInvalid(() => buildSteps([setting({ temp: 37, speed: "6.5" })], ingredients), /disables speeds above 6/);
    expect(() => buildSteps([setting({ speed: "10", text: "3 Sek./Stufe 10" })], ingredients)).not.toThrow();
    expect(() => buildSteps([setting({ temp: 120, speed: "6", text: "3 Sek./120°C/Stufe 6" })], ingredients)).not.toThrow();
  });

  it("rejects Varoma until the steaming mode exists", () => {
    expectInvalid(() => buildSteps([setting({ temp: "varoma" })], ingredients), /Varoma is not supported yet/);
  });

  it("rejects empty recipes and empty steps", () => {
    expectInvalid(() => buildSteps([], ingredients), /at least one step/);
    expectInvalid(() => buildSteps([{ parts: [] }], ingredients), /no parts/);
  });
});

describe("mismatch warnings", () => {
  const warn = (s: Parameters<typeof setting>[0]) => buildSteps([setting(s)], ingredients).warnings;

  it("warns when the text misses the speed, temperature or time", () => {
    expect(warn({ text: "3 Sek./Stufe 4" })).toEqual([expect.stringContaining("speed 5")]);
    expect(warn({ temp: 100, text: "3 Sek./90°C/Stufe 5" })).toEqual([expect.stringContaining("100 °C")]);
    expect(warn({ text: "kurz zerkleinern" })).toHaveLength(2);
  });

  it("accepts minutes plus seconds, decimal commas, soft and free time wording", () => {
    expect(warn({ time_s: 90, text: "1 Min. 30 Sek./Stufe 5" })).toEqual([]);
    expect(warn({ time_s: 90, text: "90 Sek./Stufe 5" })).toEqual([]);
    expect(warn({ speed: "0.5", text: "3 Sek./Stufe 0,5" })).toEqual([]);
    expect(warn({ speed: "soft", text: "3 Sek./sanftrühren" })).toEqual([]);
    expect(warn({ time_s: 1800, speed: "1", temp: 100, reverse: true, text: "30 Min./100°C//Stufe 1" })).toEqual([]);
  });

  it("does not match a number inside another number", () => {
    expect(warn({ time_s: 3, speed: "1", text: "30 Sek./Stufe 10" })).toHaveLength(2);
  });
});

describe("label symbols", () => {
  const R = "";
  const S = "";
  const stored = (s: Parameters<typeof setting>[0]) => {
    const { steps } = buildSteps([setting(s)], ingredients);
    const tts = steps[0]!.annotations[0]!;
    const covered = steps[0]!.text.slice(tts.position.offset, tts.position.offset + tts.position.length);
    return covered;
  };

  it("fills in the reverse symbol", () => {
    const base = { time_s: 900, temp: 100, speed: "1", reverse: true };
    expect(stored({ ...base, text: "15 Min./100°C/Linkslauf/Stufe 1" })).toBe(`15 Min./100°C/${R}/Stufe 1`);
    expect(stored({ ...base, text: "15 Min./100°C//Stufe 1" })).toBe(`15 Min./100°C/${R}/Stufe 1`);
    expect(stored({ ...base, text: "15 Min./100°C/Stufe 1" })).toBe(`15 Min./100°C/${R}/Stufe 1`);
    expect(stored({ ...base, text: `15 Min./100°C/${R}/Stufe 1` })).toBe(`15 Min./100°C/${R}/Stufe 1`);
    expect(stored({ ...base, text: "15 Min. umrühren" })).toBe(`15 Min. umrühren/${R}`);
  });

  it("leaves labels alone without reverse", () => {
    expect(stored({ time_s: 900, temp: 100, speed: "1", text: "15 Min./100°C/Stufe 1" })).toBe("15 Min./100°C/Stufe 1");
  });

  it("fills in the soft symbol", () => {
    const base = { time_s: 1200, temp: 120, speed: "soft", reverse: true };
    expect(stored({ ...base, text: "20 Min./120°C/Linkslauf/Stufe soft" })).toBe(`20 Min./120°C/${R}/Stufe ${S}`);
    expect(stored({ ...base, text: "20 Min./120°C//Stufe sanft" })).toBe(`20 Min./120°C/${R}/Stufe ${S}`);
    expect(stored({ ...base, text: "20 Min./120°C/Stufe 1" })).toBe(`20 Min./120°C/${R}/Stufe ${S}`);
    expect(stored({ ...base, reverse: false, text: "20 Min./120°C" })).toBe(`20 Min./120°C/Stufe ${S}`);
    expect(stored({ ...base, text: `20 Min./120°C/${R}/Stufe ${S}` })).toBe(`20 Min./120°C/${R}/Stufe ${S}`);
  });

  it("reproduces the official r784904 label and keeps offsets right", () => {
    const { steps, warnings } = buildSteps(
      [{ parts: [{ text: "Sauce " }, { setting: { time_s: 1200, temp: 120, speed: "soft", reverse: true, text: "20 Min./120°C/Linkslauf/Stufe soft" } }, { text: " köcheln." }] }],
      ingredients,
    );
    expect(steps[0]!.text).toBe(`Sauce 20 Min./120°C/${R}/Stufe ${S} köcheln.`);
    expect(steps[0]!.annotations[0]!.position).toEqual({ offset: 6, length: `20 Min./120°C/${R}/Stufe ${S}`.length });
    expect(warnings).toEqual([]);
  });
});

describe("label words vs flags", () => {
  const R = "";
  const S = "";
  const run = (s: Parameters<typeof setting>[0]) => buildSteps([setting(s)], ingredients);
  const label = (s: Parameters<typeof setting>[0]) => {
    const step = run(s).steps[0]!;
    const p = step.annotations[0]!.position;
    return step.text.slice(p.offset, p.offset + p.length);
  };

  it("replaces the English words too", () => {
    expect(label({ time_s: 900, temp: 100, speed: "1", reverse: true, text: "15 min/100°C/reverse/speed 1" })).toBe(`15 min/100°C/${R}/speed 1`);
    expect(label({ time_s: 900, temp: 100, speed: "soft", reverse: true, text: "15 min/100°C/reverse/speed soft" })).toBe(`15 min/100°C/${R}/speed ${S}`);
    expect(label({ time_s: 900, speed: "soft", text: "15 Min. sanft rühren" })).toBe(`15 Min. Stufe ${S} rühren`);
  });

  it("warns when the label says reverse but reverse is not set", () => {
    for (const text of ["15 Min./100°C/Linkslauf/Stufe 1", "15 min/100°C/reverse/speed 1", `15 Min./100°C/${R}/Stufe 1`]) {
      expect(run({ time_s: 900, temp: 100, speed: "1", text }).warnings).toEqual([expect.stringContaining('add "reverse": true')]);
    }
  });

  it("warns when the label says soft but speed is not soft", () => {
    for (const text of ["15 Min./Stufe soft 1", "15 min/speed 1 gentle stir", `15 Min./Stufe ${S} 1`, "15 Min./sanft/Stufe 1"]) {
      expect(run({ time_s: 900, speed: "1", text }).warnings).toEqual([expect.stringContaining('use "speed": "soft"')]);
    }
  });

  it("does not warn when the flags match", () => {
    expect(run({ time_s: 900, temp: 100, speed: "soft", reverse: true, text: "15 Min./100°C/Linkslauf/Stufe soft" }).warnings).toEqual([]);
  });
});

describe("one action per step", () => {
  it("warns when a step has two cooking actions, not when it has chips plus one action", () => {
    const two = buildSteps([{ parts: [{ setting: { time_s: 10, speed: "5", text: "10 Sek./Stufe 5" } }, { text: " mixen, dann " }, { setting: { time_s: 1200, temp: 100, speed: "1", text: "20 Min./100°C/Stufe 1" } }, { text: " kochen." }] }], ingredients);
    expect(two.warnings).toEqual([expect.stringContaining("2 cooking actions")]);
    const one = buildSteps([{ parts: [{ ingredient: "2 Zwiebeln, halbiert" }, { text: " zugeben und " }, { setting: { time_s: 3, speed: "5", text: "3 Sek./Stufe 5" } }, { text: " zerkleinern." }] }], ingredients);
    expect(one.warnings).toEqual([]);
  });
});
