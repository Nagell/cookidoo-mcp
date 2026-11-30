// Recipe images: search openly licensed photos (Openverse), download a URL
// safely, crop to a centred square, and write the credit line a license needs.

import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import sharp from "sharp";
import { ValidationError } from "./errors.js";
import type { Labels } from "./labels.js";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export interface FoundImage {
  url: string;
  title?: string;
  creator?: string;
  license: string;
  license_version?: string;
  license_url?: string;
  source?: string;
}

const FREE_LICENSES = ["cc0", "pdm", "by", "by-sa"];
const NC_LICENSES = ["by-nc", "by-nc-sa"];
// Public domain needs no credit; every CC "by" license does.
const NO_CREDIT = new Set(["cc0", "pdm"]);

export async function findImages(query: string, allowNc = false): Promise<FoundImage[]> {
  const url = new URL("https://api.openverse.org/v1/images/");
  url.searchParams.set("q", query);
  url.searchParams.set("license", [...FREE_LICENSES, ...(allowNc ? NC_LICENSES : [])].join(","));
  url.searchParams.set("page_size", "5");
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Openverse search failed (${res.status})`);
  const body = (await res.json()) as { results?: Array<Record<string, unknown>> };
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  return (body.results ?? [])
    .filter((r) => str(r.url) && str(r.license))
    .map((r) => ({
      url: String(r.url),
      title: str(r.title),
      creator: str(r.creator),
      license: String(r.license),
      license_version: str(r.license_version),
      license_url: str(r.license_url),
      source: str(r.foreign_landing_url),
    }));
}

// The credit line CC licenses require (title, author, source, license); undefined for public domain.
export function creditLine(image: Partial<FoundImage>, labels: Labels): string | undefined {
  if (!image.license || NO_CREDIT.has(image.license)) return undefined;
  const license = `CC ${image.license.toUpperCase()}${image.license_version ? ` ${image.license_version}` : ""}`;
  const de = labels.lang === "de";
  const parts = [
    `${de ? "Bild" : "Image"}: ${image.title ? `"${image.title}"` : de ? "Foto" : "Photo"}${image.creator ? ` ${de ? "von" : "by"} ${image.creator}` : ""}`,
    image.license_url ? `${license} (${image.license_url})` : license,
  ];
  if (image.source) parts.push(`${de ? "Quelle" : "Source"}: ${image.source}`);
  return parts.join(", ");
}

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateAddress(v6.slice(7));
  return v6 === "::" || v6 === "::1" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe8") || v6.startsWith("fe9") || v6.startsWith("fea") || v6.startsWith("feb");
}

export type Lookup = (host: string) => Promise<string[]>;
const defaultLookup: Lookup = async (host) => (await dnsLookup(host, { all: true })).map((a) => a.address);

async function assertPublicHttps(url: URL, lookup: Lookup): Promise<void> {
  if (url.protocol !== "https:") throw new ValidationError(`Image URL must use https: ${url.origin}`);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : await lookup(host);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) throw new ValidationError(`Image host ${url.hostname} is not a public address`);
}

// Download an image: https only, public addresses only, redirects only within the same host,
// 10 s timeout, at most 10 MB, JPEG/PNG/WebP only.
export async function downloadImage(input: string, lookup: Lookup = defaultLookup): Promise<Uint8Array<ArrayBuffer>> {
  let url = new URL(input);
  const host = url.host;
  const signal = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
  for (let hop = 0; ; hop++) {
    await assertPublicHttps(url, lookup);
    const res = await fetch(url, { redirect: "manual", signal, headers: { Accept: "image/jpeg,image/png,image/webp" } });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      const next = new URL(location, url);
      if (next.host !== host || hop >= MAX_REDIRECTS) throw new ValidationError(`Image URL redirects to another host (${next.host})`);
      url = next;
      continue;
    }
    if (!res.ok) throw new ValidationError(`Image download failed (${res.status})`);
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!IMAGE_TYPES.has(type)) throw new ValidationError(`Image must be JPEG, PNG or WebP, got "${type || "unknown"}"`);
    if (Number(res.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES) throw new ValidationError("Image is larger than 10 MB");
    return readCapped(res);
  }
}

async function readCapped(res: Response): Promise<Uint8Array<ArrayBuffer>> {
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_IMAGE_BYTES) {
      await reader.cancel();
      throw new ValidationError("Image is larger than 10 MB");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

export function decodeBase64Image(input: string): Uint8Array<ArrayBuffer> {
  const raw = input.replace(/^data:image\/[a-z+]+;base64,/i, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) throw new ValidationError("Image must be an https URL, base64 data or a find_image result");
  const bytes = new Uint8Array(Buffer.from(raw, "base64"));
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new ValidationError("Image is larger than 10 MB");
  return bytes;
}

// Centred square of the shorter side, at most 2000 px, JPEG quality 85.
export async function cropSquare(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  let img;
  try {
    img = sharp(bytes, { failOn: "error" });
    const { width, height } = await img.metadata();
    if (!width || !height) throw new Error("no size");
    const side = Math.min(width, height);
    const out = await img
      .extract({ left: Math.floor((width - side) / 2), top: Math.floor((height - side) / 2), width: side, height: side })
      .resize({ width: Math.min(side, 2000), height: Math.min(side, 2000) })
      .jpeg({ quality: 85 })
      .toBuffer();
    return new Uint8Array(out);
  } catch {
    throw new ValidationError("The image could not be read as a JPEG, PNG or WebP picture");
  }
}

// A Cookidoo image path, or the CDN URL get_recipe returns for it: reuse it without uploading.
export function cookidooImagePath(input: string): string | undefined {
  const m = /(?:^|\/)((?:prod|nonprod)\/img\/customer-recipe\/[A-Za-z0-9_-]+\.(?:bmp|jpe|jpeg|jpg|png))$/.exec(input);
  return m?.[1];
}
