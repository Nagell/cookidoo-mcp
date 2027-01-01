// Recipe images: search openly licensed photos (Openverse), download a URL
// safely, crop to a centred square, and write the credit line a license needs.

import { lookup as dnsLookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import sharp from "sharp";
import type { RecipeStore } from "../cookidoo/client.js";
import { cleanText, cookidooImagePath, creditLine, type FoundImage } from "../domain/images.js";
import { ENGLISH, GERMAN, type Labels } from "../i18n/index.js";
import { ValidationError } from "../domain/errors.js";
import { pinnedFetch } from "./pinned-fetch.js";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;
// Some hosts send good photos as image/jpg or without a real type; the data is checked anyway.
const IMAGE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "application/octet-stream"]);
const IMAGE_FORMATS = new Set(["jpeg", "png", "webp"]);
// Decoding takes memory for every pixel, however small the file is. The largest photos of
// phones with 50 megapixels have 8192 × 6144, a little more than the name says.
const MAX_IMAGE_PIXELS = 51_000_000;

const FREE_LICENSES = ["cc0", "pdm", "by", "by-sa"];
const NC_LICENSES = ["by-nc", "by-nc-sa"];

// Up to 5 openly licensed photos from Openverse; non-commercial licenses only when allowed.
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

// The result of work that cannot be stopped, or the signal's reason if that comes first.
function unlessAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    signal.addEventListener("abort", abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

// The addresses of the host, all of them public. Only these may be connected to.
async function checkedAddresses(url: URL, lookup: Lookup, signal: AbortSignal): Promise<string[]> {
  if (url.protocol !== "https:") throw new ValidationError(`Image URL must use https: ${url.origin}`);
  if (url.username || url.password) throw new ValidationError("Image URL must not contain a user name or password");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : await unlessAborted(lookup(host), signal);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) throw new ValidationError(`Image host ${url.hostname} is not a public address`);
  return addresses;
}

// Download an image: https only, public addresses only, redirects only within the same host,
// 10 s for everything including DNS, at most 10 MB, JPEG/PNG/WebP only.
export async function downloadImage(input: string, lookup: Lookup = defaultLookup): Promise<Uint8Array<ArrayBuffer>> {
  const signal = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
  try {
    return await download(new URL(input), lookup, signal);
  } catch (e) {
    // An aborted connection only says "aborted"; the signal's reason says it was the timeout.
    throw signal.aborted && !(e instanceof ValidationError) ? signal.reason : e;
  }
}

async function download(start: URL, lookup: Lookup, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  let url = start;
  // Each hop is checked again and connects only to the addresses of its own check:
  // neither a redirect nor a second DNS answer may lead the download to an internal host.
  for (let hop = 0; ; hop++) {
    const addresses = await checkedAddresses(url, lookup, signal);
    // Some image hosts refuse requests without a User-Agent; "node" is what fetch sends.
    const headers = { Accept: "image/jpeg,image/png,image/webp", "Accept-Encoding": "identity", "User-Agent": "node" };
    const res = await pinnedFetch(url, addresses, { signal, headers });
    try {
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        const next = new URL(location, url);
        if (next.host !== start.host) throw new ValidationError(`Image URL redirects to another host (${next.host})`);
        if (hop >= MAX_REDIRECTS) throw new ValidationError(`Image URL redirects more than ${MAX_REDIRECTS} times`);
        url = next;
        continue;
      }
      if (!res.ok) throw new ValidationError(`Image download failed (${res.status})`);
      const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
      if (!IMAGE_TYPES.has(type)) throw new ValidationError(`Image must be JPEG, PNG or WebP, got "${type || "unknown"}"`);
      if (Number(res.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES) throw new ValidationError("Image is larger than 10 MB");
      return await readCapped(res);
    } finally {
      // Closes the connection when the body was not read to its end.
      await res.body?.cancel().catch(() => undefined);
    }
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

// Bytes from base64 data (with or without a data: prefix), at most 10 MB.
function decodeBase64Image(input: string): Uint8Array<ArrayBuffer> {
  const raw = input.replace(/^data:image\/[a-z+]+;base64,/i, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) throw new ValidationError("Image must be an https URL, base64 data or a find_image result");
  const bytes = new Uint8Array(Buffer.from(raw, "base64"));
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new ValidationError("Image is larger than 10 MB");
  return bytes;
}

let lastCrop: Promise<void> = Promise.resolve();

// Centred square of the shorter side, at most 2000 px, JPEG quality 85. One image at a time per
// instance, because a large one can take hundreds of megabytes while it is decoded.
export function cropSquare(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const result = lastCrop.then(() => crop(bytes));
  // Without the value, so that no picture stays in memory.
  lastCrop = result.then(() => undefined, () => undefined);
  return result;
}

async function crop(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  try {
    // Only reads the header. The limit is checked below instead, for a message of its own.
    const { format, width: w, height: h } = await sharp(bytes, { limitInputPixels: false }).metadata();
    if (!IMAGE_FORMATS.has(format)) throw new ValidationError(`Image must be JPEG, PNG or WebP, got "${format}"`);
    if (w * h > MAX_IMAGE_PIXELS) throw new ValidationError(`The image has too many pixels (${w} × ${h}); at most 50 megapixels are possible`);
    // Turn by the EXIF orientation first (phone photos), and put transparent areas on white.
    // The turned picture stays raw pixels, so the photo is JPEG-encoded only once, at the end.
    const { data, info } = await sharp(bytes, { failOn: "error", limitInputPixels: MAX_IMAGE_PIXELS }).rotate().flatten({ background: "#ffffff" }).raw().toBuffer({ resolveWithObject: true });
    const { width, height, channels } = info;
    if (!width || !height) throw new Error("no size");
    const img = sharp(data, { raw: { width, height, channels } });
    const side = Math.min(width, height);
    const out = await img
      .extract({ left: Math.floor((width - side) / 2), top: Math.floor((height - side) / 2), width: side, height: side })
      .resize({ width: Math.min(side, 2000), height: Math.min(side, 2000) })
      .jpeg({ quality: 85 })
      .toBuffer();
    return new Uint8Array(out);
  } catch (e) {
    if (e instanceof ValidationError) throw e;
    throw new ValidationError("The image could not be read as a JPEG, PNG or WebP picture");
  }
}

// A recipe image as the tools take it: an https URL, base64 data, a Cookidoo image path
// or CDN URL, or a find_image result (which carries the credit its license needs).
export type ImageInput = string | FoundImage;

// Image path to PATCH, the credit line its license needs, and whether it is a new upload
// (false for a Cookidoo image path, which is reused as it is).
export async function prepareImage(store: RecipeStore, image: ImageInput, labels: Labels, lookup?: Lookup): Promise<{ path: string; credit?: string; uploaded: boolean }> {
  if (typeof image === "object") {
    const bytes = await downloadImage(image.url, lookup);
    return { path: await store.uploadImage(await cropSquare(bytes), "image/jpeg"), credit: creditLine(image, labels), uploaded: true };
  }
  const existing = cookidooImagePath(image);
  if (existing) return { path: existing, uploaded: false };
  const bytes = /^https?:\/\//i.test(image) ? await downloadImage(image, lookup) : decodeBase64Image(image);
  return { path: await store.uploadImage(await cropSquare(bytes), "image/jpeg"), uploaded: true };
}

// Credit lines in any label language, so a recipe written in German keeps its credit after an English update.
// Matched by the shape creditLine() writes ("Bild: … , CC <license>…"), so a user tip that merely
// starts with "Bild: " is not taken for one.
export const isCreditLine = (line: string) => line.includes(", CC ") && [GERMAN, ENGLISH].some((l) => line.startsWith(`${l.credit.image}: `));

// The hints with the credit line added once, as the stored text.
export const withCredit = (hints: string[], credit?: string) => (credit && !hints.includes(credit) ? [...hints, credit] : hints).join("\n");
