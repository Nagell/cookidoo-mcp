// Recipe images: search openly licensed photos (Openverse), download a URL
// safely, crop to a centred square, and write the credit line a license needs.

import { lookup as dnsLookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import sharp from "sharp";
import { IMAGE_PATH_PATTERN } from "./constants/cookidoo.js";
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
  const text = (v: unknown) => (typeof v === "string" ? cleanText(v) : undefined);
  return (body.results ?? [])
    .filter((r) => str(r.url) && str(r.license))
    .map((r) => ({
      url: String(r.url),
      title: text(r.title),
      creator: text(r.creator),
      license: String(r.license),
      license_version: str(r.license_version),
      license_url: str(r.license_url),
      source: str(r.foreign_landing_url),
    }));
}

// The credit line CC licenses require (title, author, source, license); undefined for public domain.
// Uploader-written text (titles, names): one line, no control characters, at most 120 characters.
function cleanText(value: string): string | undefined {
  const one = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  return one ? (one.length > 120 ? `${one.slice(0, 119)}…` : one) : undefined;
}

export function creditLine(image: Partial<FoundImage>, labels: Labels): string | undefined {
  image = { ...image, title: image.title && cleanText(image.title), creator: image.creator && cleanText(image.creator) };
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

// Addresses that are not public (IANA special-purpose registries). BlockList also matches
// IPv4-mapped IPv6 forms such as [::ffff:127.0.0.1] (written ::ffff:7f00:1) against the IPv4 rules.
const NOT_PUBLIC = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) NOT_PUBLIC.addSubnet(net, prefix, "ipv4");
// IPv6: only global unicast (2000::/3) can be public, minus 6to4, Teredo and the other
// IETF and documentation ranges. Everything else (::, ::1, ::ffff:…, 64:ff9b::, fc00::/7,
// fe80::/10, fec0::/10, ff00::/8, …) lies outside 2000::/3.
const GLOBAL_V6 = new BlockList();
GLOBAL_V6.addSubnet("2000::", 3, "ipv6");
for (const [net, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) NOT_PUBLIC.addSubnet(net, prefix, "ipv6");

function isPrivateAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return NOT_PUBLIC.check(ip, "ipv4");
  if (family === 6) return NOT_PUBLIC.check(ip, "ipv6") || !GLOBAL_V6.check(ip, "ipv6");
  return true;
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
      if (next.host !== host) throw new ValidationError(`Image URL redirects to another host (${next.host})`);
      if (hop >= MAX_REDIRECTS) throw new ValidationError(`Image URL redirects more than ${MAX_REDIRECTS} times`);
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
  try {
    // Turn by the EXIF orientation first (phone photos), and put transparent areas on white,
    // then read the size of the turned picture.
    const upright = await sharp(bytes, { failOn: "error" }).rotate().flatten({ background: "#ffffff" }).toBuffer();
    const img = sharp(upright);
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
const COOKIDOO_IMAGE_PATH = new RegExp(`(?:^|\\/)(${IMAGE_PATH_PATTERN})$`);
export function cookidooImagePath(input: string): string | undefined {
  const m = COOKIDOO_IMAGE_PATH.exec(input);
  return m?.[1];
}
