// Pure image helpers: the CC credit line and Cookidoo image paths. Downloads live in services.

import { IMAGE_CDN_HOST, IMAGE_PATH_PATTERN } from "../constants/cookidoo.js";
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
  if (!one) return undefined;
  // Cut by code points, so an emoji is never split into a lone surrogate.
  const chars = [...one];
  return chars.length > 120 ? `${chars.slice(0, 119).join("")}…` : one;
}

// The credit line CC licenses require (title, author, source, license); undefined for public domain.
export function creditLine(image: Partial<FoundImage>, labels: Labels): string | undefined {
  // Every field comes from the image source, so each one is reduced to a single clean line.
  const clean = (v: string | undefined) => (v ? cleanText(v) : undefined);
  image = {
    ...image,
    title: clean(image.title),
    creator: clean(image.creator),
    license: clean(image.license),
    license_version: clean(image.license_version),
    license_url: clean(image.license_url),
    source: clean(image.source),
  };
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
// The Cookidoo image path in the input, if it is one (bare path or a URL on Cookidoo's image CDN).
// A URL on any other host is a picture to download, even if its path looks like a Cookidoo one.
export function cookidooImagePath(input: string): string | undefined {
  if (/^[a-z][a-z0-9+.-]*:/i.test(input)) {
    try {
      if (new URL(input).host !== IMAGE_CDN_HOST) return undefined;
    } catch {
      return undefined;
    }
  }
  const m = COOKIDOO_IMAGE_PATH.exec(input);
  return m?.[1];
}
