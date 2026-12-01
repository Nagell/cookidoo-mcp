// The seven TM7 modes the Cookidoo created-recipe editor offers: allowed values,
// how input maps to the annotation's `data`, and the label the editor writes.
// Ranges and labels come from editor captures (editor-inventory.md); the API
// accepts more, but the editor is the contract the TM7 is known to handle.

import { ValidationError } from "./errors.js";
import { formatTime, type Labels } from "./labels.js";

export const MODE_NAMES = ["dough", "turbo", "browning", "steaming", "blend", "warm_up", "rice_cooker"] as const;
export type ModeName = (typeof MODE_NAMES)[number];

export interface ModeInput {
  name: ModeName;
  time_s?: number;
  temp?: number;
  speed?: string;
  reverse?: boolean;
  power?: "gentle" | "intense";
  pulses?: number;
  accessory?: "varoma" | "basket" | "both";
}

export interface BuiltMode {
  label: string;
  data?: Record<string, unknown>;
}

// Private-use characters the editor puts after the mode name.
export const MODE_SYMBOLS: Record<ModeName, string> = {
  dough: "",
  turbo: "",
  browning: "",
  steaming: "",
  blend: "",
  warm_up: "",
  rice_cooker: "",
};

const ACCESSORIES = { varoma: "Varoma", basket: "SimmeringBasket", both: "VaromaAndSimmeringBasket" } as const;
const POWERS = { gentle: "Gentle", intense: "Intense" } as const;
const WARM_UP_TEMPS = [37, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90];
const BROWNING_TEMPS = [140, 145, 150, 155, 160];

function halfSteps(from: number, to: number): string[] {
  const out: string[] = [];
  for (let v = from; v <= to; v += 0.5) out.push(String(v));
  return out;
}

const STEAMING_SPEEDS = ["soft", ...halfSteps(0.5, 5)];
const BLEND_SPEEDS = halfSteps(6, 8);
const WARM_UP_SPEEDS = ["soft", "1", "2"];

function speedOf(m: ModeInput, allowed: string[], where: string): string {
  const raw = (m.speed ?? "").trim().toLowerCase();
  const speed = raw === "soft" ? "soft" : raw === "" ? "" : String(Number(raw.replace(",", ".")));
  if (!allowed.includes(speed)) throw new ValidationError(`${where}: ${m.name} speed "${m.speed ?? ""}" is not allowed; use ${allowed.join(", ")}`);
  return speed;
}

function wholeTime(m: ModeInput, min: number, max: number, where: string): number {
  const t = m.time_s;
  if (t === undefined || !Number.isInteger(t) || t < min || t > max) {
    throw new ValidationError(`${where}: ${m.name} needs time_s as whole seconds from ${min} to ${max} (the Cookidoo editor's limit)`);
  }
  return t;
}

function noField(m: ModeInput, fields: Array<keyof ModeInput>, where: string): void {
  for (const f of fields) if (m[f] !== undefined) throw new ValidationError(`${where}: ${m.name} takes no ${f}`);
}

function label(m: ModeInput, labels: Labels, value?: string): string {
  const head = `${labels.modes[m.name]} ${MODE_SYMBOLS[m.name]}`;
  return value === undefined ? head : `${head}/${value}`;
}

export function buildMode(m: ModeInput, labels: Labels, where: string): BuiltMode {
  switch (m.name) {
    case "dough": {
      noField(m, ["temp", "speed", "reverse", "power", "pulses", "accessory"], where);
      const time = wholeTime(m, 1, 20 * 60, where);
      return { label: label(m, labels, formatTime(time, labels)), data: { time } };
    }
    case "turbo": {
      noField(m, ["temp", "speed", "reverse", "power", "accessory"], where);
      if (m.time_s !== 0.5 && m.time_s !== 1 && m.time_s !== 2) throw new ValidationError(`${where}: turbo time_s must be 0.5, 1 or 2`);
      if (m.pulses !== undefined && (!Number.isInteger(m.pulses) || m.pulses < 1 || m.pulses > 9)) throw new ValidationError(`${where}: turbo pulses must be 1–9`);
      const data: Record<string, unknown> = { time: m.time_s };
      if (m.pulses !== undefined) data.pulseCount = m.pulses;
      return { label: label(m, labels, formatTime(m.time_s, labels)), data };
    }
    case "browning": {
      noField(m, ["speed", "reverse", "pulses", "accessory"], where);
      const time = wholeTime(m, 1, 30 * 60, where);
      if (m.temp === undefined || !BROWNING_TEMPS.includes(m.temp)) throw new ValidationError(`${where}: browning temp must be ${BROWNING_TEMPS.join(", ")}`);
      if (m.power === undefined || !(m.power in POWERS)) throw new ValidationError(`${where}: browning needs power "gentle" or "intense"`);
      return { label: label(m, labels), data: { time, temperature: { value: String(m.temp), unit: "C" }, power: POWERS[m.power] } };
    }
    case "steaming": {
      noField(m, ["temp", "power", "pulses"], where);
      const time = wholeTime(m, 1, 99 * 60, where);
      const speed = speedOf(m, STEAMING_SPEEDS, where);
      const accessory = m.accessory ?? "varoma";
      if (!(accessory in ACCESSORIES)) throw new ValidationError(`${where}: steaming accessory must be varoma, basket or both`);
      return {
        label: label(m, labels, formatTime(time, labels)),
        data: { time, speed, direction: m.reverse ? "CCW" : "CW", accessory: ACCESSORIES[accessory] },
      };
    }
    case "blend": {
      noField(m, ["temp", "reverse", "power", "pulses", "accessory"], where);
      const time = wholeTime(m, 10, 5 * 60, where);
      const speed = speedOf(m, BLEND_SPEEDS, where);
      return { label: label(m, labels, formatTime(time, labels)), data: { time, speed } };
    }
    case "warm_up": {
      noField(m, ["time_s", "reverse", "power", "pulses", "accessory"], where);
      if (m.temp === undefined || !WARM_UP_TEMPS.includes(m.temp)) throw new ValidationError(`${where}: warm_up temp must be ${WARM_UP_TEMPS.join(", ")}`);
      const speed = speedOf(m, WARM_UP_SPEEDS, where);
      return { label: label(m, labels, `${m.temp}°C`), data: { temperature: { value: String(m.temp), unit: "C" }, speed } };
    }
    case "rice_cooker": {
      noField(m, ["time_s", "temp", "speed", "reverse", "power", "pulses", "accessory"], where);
      return { label: label(m, labels) };
    }
    default:
      throw new ValidationError(`${where}: unknown mode "${String((m as { name: unknown }).name)}"; use ${MODE_NAMES.join(", ")}`);
  }
}

// Inverse of buildMode for annotations read back from Cookidoo; undefined for unknown names.
export function modeFromAnnotation(name: string | undefined, data: Record<string, unknown> | undefined): ModeInput | undefined {
  if (!name || !(MODE_NAMES as readonly string[]).includes(name)) return undefined;
  const d = data ?? {};
  const temp = (d.temperature as { value?: unknown } | undefined)?.value;
  const m: ModeInput = { name: name as ModeName };
  if (d.time !== undefined) m.time_s = Number(d.time);
  if (temp !== undefined && Number.isFinite(Number(temp))) m.temp = Number(temp);
  if (d.speed !== undefined) m.speed = String(d.speed);
  if (d.direction === "CCW") m.reverse = true;
  if (d.power === "Gentle") m.power = "gentle";
  if (d.power === "Intense") m.power = "intense";
  if (d.pulseCount !== undefined) m.pulses = Number(d.pulseCount);
  const accessory = Object.entries(ACCESSORIES).find(([, v]) => v === d.accessory)?.[0];
  if (accessory) m.accessory = accessory as ModeInput["accessory"];
  return m;
}
