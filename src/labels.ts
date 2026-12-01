// Per-language strings the Cookidoo web editor writes into step labels.
// Captured from the editor in German (cookidoo.de, de-DE) and English
// (cookidoo.co.uk, en-GB); see openspec/changes/add-modes-images-and-labels/editor-inventory.md.

import type { ModeName } from "./constants/modes.js";

export interface Labels {
  lang: "de" | "en";
  modes: Record<ModeName, string>;
  minutes: string;
  seconds: string;
  // Word in front of the speed, inserted when a soft-stirring symbol has no place yet.
  speed: string;
}

export const GERMAN: Labels = {
  lang: "de",
  modes: {
    dough: "Teig kneten",
    turbo: "Turbo",
    browning: "Anbraten",
    steaming: "Dampfgaren",
    blend: "Pürieren",
    warm_up: "Erwärmen",
    rice_cooker: "Reis kochen",
  },
  minutes: "Min.",
  seconds: "Sek.",
  speed: "Stufe",
};

export const ENGLISH: Labels = {
  lang: "en",
  modes: {
    dough: "Dough",
    turbo: "Turbo",
    browning: "Browning",
    steaming: "Steaming",
    blend: "Blend",
    warm_up: "Warm Up",
    rice_cooker: "Rice Cooker",
  },
  minutes: "min",
  seconds: "sec",
  speed: "speed",
};

// `de-*` → German, `en-*` → English, anything else → German with a warning.
export function labelsFor(locale: string | undefined, warn: (message: string) => void = console.warn): Labels {
  const lang = (locale ?? "").toLowerCase().split("-")[0];
  if (lang === "de") return GERMAN;
  if (lang === "en") return ENGLISH;
  warn(`COOKIDOO_LOCALE "${locale ?? ""}" has no label table; using German labels`);
  return GERMAN;
}

// Time as the editor writes it: "2 Min.", "30 Sek.", "1 Min. 30 Sek.", "75 Min.", "0.5 Sek." (no hours).
export function formatTime(seconds: number, labels: Labels): string {
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round((seconds - minutes * 60) * 10) / 10;
  const parts: string[] = [];
  if (minutes > 0) parts.push(`${minutes} ${labels.minutes}`);
  if (rest > 0 || minutes === 0) parts.push(`${rest} ${labels.seconds}`);
  return parts.join(" ");
}
