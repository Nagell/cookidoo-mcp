// Pure image helpers: the CC credit line and Cookidoo image paths. Downloads live in services.

import { IMAGE_PATH_PATTERN } from "../constants/cookidoo.js";
import type { Labels } from "../i18n/index.js";

export interface FoundImage {
  url: string;
  title?: string;
  creator?: string;
  license: string;
  license_version?: string;
  license_url?: string;
  source?: string;
}

// Public domain needs no credit; every CC "by" license does.
const NO_CREDIT = new Set(["cc0", "pdm"]);

// Uploader-written text (titles, names): one line, no control characters, at most 120 characters.
export function cleanText(value: string): string | undefined {
  const one = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  return one ? (one.length > 120 ? `${one.slice(0, 119)}…` : one) : undefined;
}

// The credit line CC licenses require (title, author, source, license); undefined for public domain.
export function creditLine(image: Partial<FoundImage>, labels: Labels): string | undefined {
  image = { ...image, title: image.title && cleanText(image.title), creator: image.creator && cleanText(image.creator) };
  if (!image.license || NO_CREDIT.has(image.license)) return undefined;
  const license = `CC ${image.license.toUpperCase()}${image.license_version ? ` ${image.license_version}` : ""}`;
  const w = labels.credit;
  const parts = [
    `${w.image}: ${image.title ? `"${image.title}"` : w.photo}${image.creator ? ` ${w.by} ${image.creator}` : ""}`,
    image.license_url ? `${license} (${image.license_url})` : license,
  ];
  if (image.source) parts.push(`${w.source}: ${image.source}`);
  return parts.join(", ");
}

// A Cookidoo image path, or the CDN URL get_recipe returns for it: reuse it without uploading.
const COOKIDOO_IMAGE_PATH = new RegExp(`(?:^|\\/)(${IMAGE_PATH_PATTERN})$`);
// The Cookidoo image path in the input, if it is one (bare path or CDN URL).
export function cookidooImagePath(input: string): string | undefined {
  const m = COOKIDOO_IMAGE_PATH.exec(input);
  return m?.[1];
}
