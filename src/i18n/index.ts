// Label tables per language: pick one for a locale, and format times the way the editor does.

import { GERMAN } from "./de.js";
import { ENGLISH } from "./en.js";
import type { Labels, Lang } from "./types.js";

export type { Labels, Lang } from "./types.js";
export { ENGLISH, GERMAN };

const TABLES: Record<Lang, Labels> = { de: GERMAN, en: ENGLISH };

// `de-*` → German, `en-*` → English, anything else → German with a warning.
export function labelsFor(locale: string | undefined, warn: (message: string) => void = console.warn): Labels {
  const lang = (locale ?? "").toLowerCase().split("-")[0] ?? "";
  if (Object.hasOwn(TABLES, lang)) return TABLES[lang as Lang];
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
