// Task 2.1: check the signed image upload against the real account once.
//   pnpm exec tsx --env-file-if-exists=.env scripts/image-probe.ts <file.jpg|file.png>
// Creates the recipe "COOKIDOO Image Probe", uploads the file, sets it as the
// recipe image and prints what Cookidoo reads back. The recipe is left in place.

import { readFileSync } from "node:fs";
import { CookidooClient } from "../src/cookidoo.js";

const file = process.argv[2];
if (!file) throw new Error("Usage: image-probe.ts <file.jpg|file.png>");
const contentType = file.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";

const client = new CookidooClient({
  email: process.env.COOKIDOO_EMAIL ?? "",
  password: process.env.COOKIDOO_PASSWORD ?? "",
  country: process.env.COOKIDOO_COUNTRY ?? "de",
  locale: process.env.COOKIDOO_LOCALE ?? "de-DE",
});

const id = await client.createRecipe("COOKIDOO Image Probe");
console.log("created", id, client.recipeUrl(id));
const path = await client.uploadImage(new Uint8Array(readFileSync(file)), contentType);
console.log("uploaded", path);
await client.patchRecipe(id, { image: path });
const recipe = await client.getRecipe(id);
console.log("read back image:", recipe.image ?? "(none)");
