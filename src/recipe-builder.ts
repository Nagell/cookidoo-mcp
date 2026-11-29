// Turns structured steps into Cookidoo step text plus annotations.
// The caller writes all text; the server only computes positions (UTF-16
// code units, which is what JS string indices are) and validates values.

import type { RecipeAnnotation, RecipeStep } from "./cookidoo.js";

export interface SettingInput {
  time_s: number;
  temp?: number | string;
  speed: string;
  reverse?: boolean;
  text: string;
}

// New part kinds (e.g. `mode`) can be added to this union later.
export type StepPart = { text: string } | { ingredient: string } | { setting: SettingInput };

export interface StepInput {
  parts: StepPart[];
}

export interface BuildResult {
  steps: RecipeStep[];
  warnings: string[];
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

// Manual settings in the editor and the API: 37, 40–120 in 5° steps, 98. 140–160 °C exists only in the Anbraten mode.
const ALLOWED_TEMPS = new Set<number>([37, 98, ...range(40, 120, 5)]);
const ALLOWED_TEMPS_TEXT = "37, 40–120 in 5° steps, or 98 (140–160 °C only in the Anbraten mode, not supported yet)";
const ALLOWED_SPEEDS_TEXT = '"soft" or 0.5–10 in 0.5 steps';

function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let v = from; v <= to; v += step) out.push(v);
  return out;
}

// Returns the speed as Cookidoo stores it ("soft", "0.5", "5", …) or undefined if not allowed.
export function normalizeSpeed(speed: string): string | undefined {
  if (speed.trim().toLowerCase() === "soft") return "soft";
  const n = Number(speed.trim().replace(",", "."));
  if (!Number.isFinite(n) || n < 0.5 || n > 10 || !Number.isInteger(n * 2)) return undefined;
  return String(n);
}

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]!;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length]!;
}

function closest(value: string, options: string[]): string | undefined {
  let best: string | undefined;
  let bestScore = Infinity;
  for (const o of options) {
    const score = levenshtein(value.toLowerCase(), o.toLowerCase());
    if (score < bestScore) {
      best = o;
      bestScore = score;
    }
  }
  return best;
}

function settingData(s: SettingInput, where: string): Record<string, unknown> {
  if (typeof s.text !== "string" || s.text.trim() === "") throw new ValidationError(`${where}: setting needs a non-empty "text" (the label the user sees, e.g. "3 Sek./Stufe 5")`);
  if (!Number.isInteger(s.time_s) || s.time_s <= 0) throw new ValidationError(`${where}: time_s must be a positive whole number of seconds`);
  if (typeof s.temp === "string") {
    throw new ValidationError(
      `${where}: ${s.temp.toLowerCase() === "varoma" ? "Varoma is not supported yet (it comes with the steaming mode)" : `temperature must be a number (${ALLOWED_TEMPS_TEXT})`}`,
    );
  }
  if (s.temp !== undefined && !ALLOWED_TEMPS.has(s.temp)) throw new ValidationError(`${where}: temperature ${s.temp} °C is not allowed; use ${ALLOWED_TEMPS_TEXT}`);
  const speed = normalizeSpeed(String(s.speed));
  if (!speed) throw new ValidationError(`${where}: speed "${s.speed}" is not allowed; use ${ALLOWED_SPEEDS_TEXT}`);
  // Basis: the Cookidoo web editor disables speeds above 6 whenever a temperature is set.
  if (s.temp !== undefined && speed !== "soft" && Number(speed) > 6) {
    throw new ValidationError(`${where}: speed ${speed} with heat is not allowed; the Cookidoo web editor disables speeds above 6 when a temperature is set`);
  }
  const data: Record<string, unknown> = { time: s.time_s, speed };
  if (s.temp !== undefined) data.temperature = { value: String(s.temp), unit: "C" };
  if (s.reverse) data.direction = "CCW";
  return data;
}

export const REVERSE_SYMBOL = "";
export const SOFT_SYMBOL = "";

// German and English words for reverse and soft stirring in a label.
const REVERSE_WORD = /linkslauf|reverse/i;
const SOFT_WORD = /\b(?:soft|sanft\S*|gentle(?:\s+stir\S*)?)/i;

// Fill in the Thermomix symbols as official recipes write them, e.g.
// "20 Min./120°C//Stufe " (r784904). Claude may write readable
// text ("Linkslauf", "Stufe soft") or leave the symbol out.
export function normalizeLabel(text: string, opts: { reverse?: boolean; soft?: boolean }): string {
  let out = text;
  if (opts.reverse && !out.includes(REVERSE_SYMBOL)) {
    if (REVERSE_WORD.test(out)) out = out.replace(REVERSE_WORD, REVERSE_SYMBOL);
    else if (out.includes("//")) out = out.replace("//", `/${REVERSE_SYMBOL}/`);
    else if (/Stufe/i.test(out)) out = out.replace(/Stufe/i, (m) => `${REVERSE_SYMBOL}/${m}`);
    else out = `${out}/${REVERSE_SYMBOL}`;
  }
  if (opts.soft && !out.includes(SOFT_SYMBOL)) {
    const speedPart = /(Stufe|speed)(?:\s+(?:\d+(?:[.,]\d+)?|soft|sanft\S*|gentle))?/i;
    if (speedPart.test(out)) out = out.replace(speedPart, (_m, word: string) => `${word} ${SOFT_SYMBOL}`);
    else if (SOFT_WORD.test(out)) out = out.replace(SOFT_WORD, `Stufe ${SOFT_SYMBOL}`);
    else out = `${out}/Stufe ${SOFT_SYMBOL}`;
  }
  return out;
}

// Locale-neutral check that the label mentions the values (digits only).
function mismatchWarnings(s: SettingInput, where: string): string[] {
  const text = s.text.replace(/,/g, ".");
  const has = (n: number | string) => new RegExp(`(^|[^0-9.])${String(n).replace(".", "\\.")}([^0-9]|$)`).test(text);
  const out: string[] = [];
  const speed = normalizeSpeed(String(s.speed));
  if (speed && speed !== "soft" && !has(speed)) out.push(`${where}: setting text "${s.text}" does not mention speed ${speed}`);
  if (typeof s.temp === "number" && !has(s.temp)) out.push(`${where}: setting text "${s.text}" does not mention ${s.temp} °C`);
  const minutes = Math.floor(s.time_s / 60);
  const seconds = s.time_s % 60;
  const timeOk = has(s.time_s) || (minutes > 0 && has(minutes) && (seconds === 0 || has(seconds)));
  if (!timeOk) out.push(`${where}: setting text "${s.text}" does not mention the time (${s.time_s} s)`);
  // The flags drive the machine; the words only label it. Catch labels that promise what the flags don't set.
  if (!s.reverse && (REVERSE_WORD.test(s.text) || s.text.includes(REVERSE_SYMBOL))) {
    out.push(`${where}: setting text "${s.text}" says reverse, but reverse is not set; add "reverse": true or remove the word`);
  }
  if (speed !== "soft" && (SOFT_WORD.test(s.text) || s.text.includes(SOFT_SYMBOL))) {
    out.push(`${where}: setting text "${s.text}" says soft stirring, but speed is ${speed}; use "speed": "soft" or remove the word`);
  }
  return out;
}

export function buildSteps(steps: StepInput[], ingredients: string[]): BuildResult {
  if (steps.length === 0) throw new ValidationError("A recipe needs at least one step");
  const known = new Set(ingredients);
  const warnings: string[] = [];
  const built = steps.map((step, i) => {
    const where = `Step ${i + 1}`;
    if (step.parts.length === 0) throw new ValidationError(`${where} has no parts`);
    let text = "";
    const annotations: RecipeAnnotation[] = [];
    step.parts.forEach((part, j) => {
      const at = `${where}, part ${j + 1}`;
      if ("ingredient" in part) {
        if (!known.has(part.ingredient)) {
          const hint = closest(part.ingredient, ingredients);
          throw new ValidationError(`${at}: ingredient "${part.ingredient}" is not in the ingredient list${hint ? `; closest is "${hint}"` : ""}. Chips must match an ingredient line exactly.`);
        }
        annotations.push({ type: "INGREDIENT", data: { description: part.ingredient }, position: { offset: text.length, length: part.ingredient.length } });
        text += part.ingredient;
      } else if ("setting" in part) {
        const data = settingData(part.setting, at);
        const label = normalizeLabel(part.setting.text, { reverse: part.setting.reverse, soft: data.speed === "soft" });
        warnings.push(...mismatchWarnings({ ...part.setting, text: label }, at));
        annotations.push({ type: "TTS", data, position: { offset: text.length, length: label.length } });
        text += label;
      } else {
        text += part.text;
      }
    });
    if (text.trim() === "") throw new ValidationError(`${where} has no text`);
    const actions = annotations.filter((a) => a.type !== "INGREDIENT").length;
    if (actions > 1) {
      warnings.push(`${where} has ${actions} cooking actions; recommended: one action per step (e.g. mix in one step, cook in the next) so the TM7 screen stays short. Not required.`);
    }
    return { text, annotations };
  });
  return { steps: built, warnings };
}
