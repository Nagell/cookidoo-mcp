import { describe, expect, it } from "vitest";
import { normalizeRecipe, toPatchBody } from "../src/cookidoo.js";
import { ENGLISH, formatTime, GERMAN, labelsFor } from "../src/i18n/index.js";
import { buildMode, type ModeInput } from "../src/modes.js";
import { buildSteps, ValidationError, type StepInput } from "../src/recipe-builder.js";
import { stepToParts } from "../src/tools.js";

const ingredients = ["100g Wasser", "200 g Mehl", "2 Zwiebeln, halbiert"];
const step = (...parts: StepInput["parts"]): StepInput => ({ parts });
const only = (mode: ModeInput, tools?: string[]) => buildSteps([step({ mode })], ingredients, tools ? { tools } : {}).steps[0]!;

// Labels and data as the Cookidoo editor saved them (editor-inventory-raw.md, 23:04:25 and 23:34:53 UTC).
describe("mode labels and data match the editor", () => {
  const cases: Array<[ModeInput, string, string, Record<string, unknown> | undefined]> = [
    [{ name: "dough", time_s: 90 }, "Teig kneten /1 Min. 30 Sek.", "Dough /1 min 30 sec", { time: 90 }],
    [{ name: "turbo", time_s: 0.5, pulses: 3 }, "Turbo /0.5 Sek.", "Turbo /0.5 sec", { time: 0.5, pulseCount: 3 }],
    [
      { name: "browning", time_s: 600, temp: 160, power: "gentle" },
      "Anbraten ",
      "Browning ",
      { time: 600, temperature: { value: "160", unit: "C" }, power: "Gentle" },
    ],
    [
      { name: "steaming", time_s: 4500, speed: "3", accessory: "both" },
      "Dampfgaren /75 Min.",
      "Steaming /75 min",
      { time: 4500, speed: "3", direction: "CW", accessory: "VaromaAndSimmeringBasket" },
    ],
    [{ name: "blend", time_s: 30, speed: "6.5" }, "Pürieren /30 Sek.", "Blend /30 sec", { time: 30, speed: "6.5" }],
    [{ name: "warm_up", temp: 70, speed: "1" }, "Erwärmen /70°C", "Warm Up /70°C", { temperature: { value: "70", unit: "C" }, speed: "1" }],
    [{ name: "rice_cooker" }, "Reis kochen ", "Rice Cooker ", undefined],
  ];

  for (const [input, de, en, data] of cases) {
    it(`${input.name}`, () => {
      const built = only(input);
      expect(built.text).toBe(de);
      const a = built.annotations[0]!;
      expect(a).toMatchObject({ type: "MODE", name: input.name, position: { offset: 0, length: de.length } });
      expect(a.data).toEqual(data);
      if (data === undefined) expect("data" in a).toBe(false);
      expect(buildMode(input, ENGLISH, "x").label).toBe(en);
    });
  }

  it("matches the captured English labels with their lengths", () => {
    expect(buildMode({ name: "dough", time_s: 120 }, ENGLISH, "x").label).toBe("Dough /2 min");
    expect(buildMode({ name: "turbo", time_s: 1 }, ENGLISH, "x").label).toBe("Turbo /1 sec");
    expect(buildMode({ name: "steaming", time_s: 1200, speed: "1" }, ENGLISH, "x").label).toHaveLength(17);
    expect(formatTime(90, ENGLISH)).toBe("1 min 30 sec");
  });

  it("steaming defaults to the Varoma, reverse sets CCW", () => {
    const built = only({ name: "steaming", time_s: 720, speed: "3" });
    expect(built.text).toBe("Dampfgaren /12 Min.");
    expect(built.annotations[0]!.data).toMatchObject({ accessory: "Varoma", direction: "CW" });
    expect(only({ name: "steaming", time_s: 720, speed: "soft", reverse: true }).annotations[0]!.data).toMatchObject({ speed: "soft", direction: "CCW" });
  });
});

describe("mode ranges and time limits", () => {
  const invalid: Array<[ModeInput, RegExp]> = [
    [{ name: "dough", time_s: 0 }, /whole seconds from 1 to 1200/],
    [{ name: "dough", time_s: 20 * 60 + 1 }, /1 to 1200/],
    [{ name: "turbo", time_s: 3 }, /0.5, 1 or 2/],
    [{ name: "turbo", time_s: 1, pulses: 10 }, /pulses must be 1–9/],
    [{ name: "browning", time_s: 600, temp: 120, power: "gentle" }, /140, 145/],
    [{ name: "browning", time_s: 600, temp: 160 }, /power/],
    [{ name: "browning", time_s: 30 * 60 + 1, temp: 160, power: "intense" }, /1 to 1800/],
    [{ name: "steaming", time_s: 600, speed: "5.5" }, /speed "5.5" is not allowed/],
    [{ name: "steaming", time_s: 99 * 60 + 1, speed: "1" }, /1 to 5940/],
    [{ name: "blend", time_s: 9, speed: "7" }, /10 to 300/],
    [{ name: "blend", time_s: 301, speed: "7" }, /10 to 300/],
    [{ name: "blend", time_s: 30, speed: "5" }, /speed "5" is not allowed/],
    [{ name: "warm_up", temp: 95, speed: "1" }, /warm_up temp/],
    [{ name: "warm_up", temp: 70, speed: "3" }, /speed "3"/],
    [{ name: "warm_up", temp: 70, speed: "1", time_s: 60 }, /takes no time_s/],
    [{ name: "rice_cooker", time_s: 60 }, /takes no time_s/],
  ];
  for (const [input, message] of invalid) {
    it(`rejects ${JSON.stringify(input)}`, () => {
      expect(() => only(input)).toThrow(ValidationError);
      expect(() => only(input)).toThrow(message);
    });
  }

  it("rejects an unknown mode name", () => {
    expect(() => only({ name: "slow_cooking" } as unknown as ModeInput)).toThrow(/unknown mode "slow_cooking"/);
  });

  it("rejects a manual setting longer than 99 minutes", () => {
    const setting = { time_s: 99 * 60 + 1, speed: "1", text: "100 Min./Stufe 1" };
    expect(() => buildSteps([step({ setting })], ingredients)).toThrow(/99 minutes/);
  });
});

describe("chip text", () => {
  it("covers the short text and keeps the ingredient line as description", () => {
    const built = buildSteps([step({ ingredient: "2 Zwiebeln, halbiert", text: "Zwiebeln" }, { text: " in den Mixtopf geben." })], ingredients).steps[0]!;
    expect(built.text).toBe("Zwiebeln in den Mixtopf geben.");
    expect(built.annotations[0]).toEqual({ type: "INGREDIENT", data: { description: "2 Zwiebeln, halbiert" }, position: { offset: 0, length: 8 } });
  });

  it("without text covers the ingredient line verbatim", () => {
    const built = buildSteps([step({ ingredient: "200 g Mehl" })], ingredients).steps[0]!;
    expect(built.annotations[0]!.position.length).toBe("200 g Mehl".length);
  });
});

describe("device rules", () => {
  const varoma = (speed = "2") => step({ setting: { time_s: 600, temp: "varoma", speed, text: `10 Min./Varoma/Stufe ${speed}` } });

  it("browning and steaming need TM7 only", () => {
    expect(() => only({ name: "browning", time_s: 600, temp: 160, power: "gentle" }, ["TM6"])).toThrow(/only on the TM7/);
    expect(() => only({ name: "steaming", time_s: 600, speed: "1" }, ["TM7", "TM5"])).toThrow(/only on the TM7/);
    expect(only({ name: "dough", time_s: 60 }, ["TM6", "TM5"]).text).toContain("Teig kneten");
  });

  it("manual Varoma: rejected with TM7, unit C with TM6, no unit for TM5 only", () => {
    expect(() => buildSteps([varoma()], ingredients, { tools: ["TM7", "TM6"] })).toThrow(/not available on the TM7/);
    expect(buildSteps([varoma()], ingredients, { tools: ["TM6"] }).steps[0]!.annotations[0]!.data).toEqual({ time: 600, speed: "2", temperature: { value: "varoma", unit: "C" } });
    expect(buildSteps([varoma()], ingredients, { tools: ["TM6", "TM5"] }).steps[0]!.annotations[0]!.data).toMatchObject({ temperature: { value: "varoma", unit: "C" } });
    expect(buildSteps([varoma()], ingredients, { tools: ["TM5"] }).steps[0]!.annotations[0]!.data).toMatchObject({ temperature: { value: "varoma" } });
    expect(buildSteps([varoma()], ingredients, { tools: ["TM5"] }).steps[0]!.annotations[0]!.data!.temperature).not.toHaveProperty("unit");
  });

  it("Varoma counts as heat: speeds above 6 are rejected", () => {
    expect(() => buildSteps([varoma("7")], ingredients, { tools: ["TM6"] })).toThrow(/with heat is not allowed/);
  });
});

describe("round trip through stepToParts", () => {
  it("decodes modes, chip text and Varoma back into the parts that built them", () => {
    const parts: StepInput["parts"] = [
      { ingredient: "2 Zwiebeln, halbiert", text: "Zwiebeln" },
      { text: " anbraten: " },
      { mode: { name: "dough", time_s: 90 } },
      { text: " " },
      { mode: { name: "steaming", time_s: 720, speed: "3", reverse: true, accessory: "basket" } },
      { text: " " },
      { mode: { name: "turbo", time_s: 1, pulses: 2 } },
      { text: " " },
      { mode: { name: "rice_cooker" } },
    ];
    const built = buildSteps([{ parts }], ingredients).steps[0]!;
    expect(stepToParts(built).parts).toEqual(parts);

    const tm6 = [{ text: "Garen " }, { setting: { time_s: 600, temp: "varoma", speed: "2", text: "10 Min./Varoma/Stufe 2" } }];
    expect(stepToParts(buildSteps([{ parts: tm6 }], ingredients, { tools: ["TM6"] }).steps[0]!).parts).toEqual(tm6);
  });

  it("decodes modes after the read-back normalisation (keeps the annotation name)", () => {
    const parts: StepInput["parts"] = [{ mode: { name: "blend", time_s: 30, speed: "7" } }, { text: " " }, { mode: { name: "rice_cooker" } }];
    const built = buildSteps([{ parts }], ingredients);
    const read = normalizeRecipe(toPatchBody({ ingredients, steps: built.steps }), "r1");
    expect(stepToParts(read.steps[0]!).parts).toEqual(parts);
  });

  it("keeps unknown MODE annotations aside", () => {
    const decoded = stepToParts({ text: "Slow ", annotations: [{ type: "MODE", name: "slow_cooking", data: {}, position: { offset: 0, length: 6 } }] });
    expect(decoded.other_annotations).toHaveLength(1);
  });
});

describe("label table", () => {
  it("is chosen by COOKIDOO_LOCALE, German as fallback with a warning", () => {
    const warnings: string[] = [];
    expect(labelsFor("de-DE")).toBe(GERMAN);
    expect(labelsFor("en-GB")).toBe(ENGLISH);
    expect(labelsFor("fr-FR", (m) => warnings.push(m))).toBe(GERMAN);
    expect(warnings).toEqual([expect.stringContaining("fr-FR")]);
  });

  it("English locale uses English mode labels and the 'speed' word for soft stirring", () => {
    const built = buildSteps(
      [step({ mode: { name: "blend", time_s: 30, speed: "7" } }), step({ setting: { time_s: 90, temp: 100, speed: "soft", reverse: true, text: "1 min 30 sec/100°C" } })],
      ingredients,
      { labels: ENGLISH },
    );
    expect(built.steps[0]!.text).toBe("Blend /30 sec");
    expect(built.steps[1]!.text).toBe("1 min 30 sec/100°C//speed ");
  });
});

describe("settings without a time", () => {
  it("round-trips the editor's time-less setting (raw capture 23:04:25)", () => {
    const captured = { text: "Erwärmen \uE019/70°C \uE003/Stufe 10", annotations: [{ type: "TTS", data: { speed: "10", direction: "CCW" }, position: { offset: 16, length: 10 } }] };
    const parts = stepToParts(captured).parts;
    expect(parts[1]).toEqual({ setting: { speed: "10", reverse: true, text: "\uE003/Stufe 10" } });
    const rebuilt = buildSteps([{ parts }], ingredients).steps[0]!;
    expect(rebuilt.annotations[0]!.data).toEqual({ speed: "10", direction: "CCW" });
    expect(rebuilt.text).toBe(captured.text);
  });
});

describe("label warnings match each value next to its unit", () => {
  const warn = (setting: Record<string, unknown>, tools?: string[]) =>
    buildSteps([{ parts: [{ setting: setting as never }] }], ingredients, tools ? { tools } : {}).warnings;

  it("catches the mismatches the review measured", () => {
    expect(warn({ time_s: 5, speed: "5", text: "5 Sek./Stufe 5.5" })).toEqual([expect.stringContaining("does not mention speed 5")]);
    expect(warn({ time_s: 3, speed: "1", text: "3 Sek./Stufe 1,5" })).toEqual([expect.stringContaining("does not mention speed 1")]);
    expect(warn({ time_s: 5, speed: "5", text: "5 Sek./Stufe 4" })).toEqual([expect.stringContaining("does not mention speed 5")]);
    expect(warn({ time_s: 3, speed: "4", text: "3.5 Sek./Stufe 4" })).toEqual([expect.stringContaining("does not mention the time")]);
    expect(warn({ time_s: 600, speed: "3", temp: "varoma", text: "10 Min./120°C/Stufe 3" }, ["TM6"])).toEqual([expect.stringContaining("does not mention Varoma")]);
    expect(warn({ time_s: 120, speed: "soft", text: "2 Min./Stufe 5" })).toEqual([expect.stringContaining("names a speed number, but speed is soft")]);
  });

  it("stays quiet for labels the editor writes", () => {
    expect(warn({ time_s: 90, speed: "1", temp: 100, reverse: true, text: "1 Min. 30 Sek./100°C//Stufe 1" })).toEqual([]);
    expect(warn({ time_s: 3, speed: "5", text: "3 sec/speed 5" })).toEqual([]);
    expect(warn({ time_s: 600, speed: "1", temp: "varoma", text: "10 Min./Varoma/Stufe 1" }, ["TM6"])).toEqual([]);
    expect(warn({ time_s: 60, speed: "1", text: "1 Min./Stufe 1.0" })).toEqual([]);
    expect(warn({ time_s: 120, speed: "soft", text: "2 Min./Stufe soft" })).toEqual([]);
  });
});
