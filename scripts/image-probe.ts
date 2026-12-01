// Task 2.1: check the signed image upload against the real account once.
//   pnpm exec tsx --env-file-if-exists=.env scripts/image-probe.ts <file.jpg|file.png>
// Creates the recipe "COOKIDOO Image Probe", uploads the file, sets it as the
// recipe image and prints what Cookidoo reads back. The recipe is left in place.

import { readFileSync } from "node:fs";
import { loadCookidooConfig } from "../src/config/env.js";
import { CookidooClient } from "../src/cookidoo/client.js";

const file = process.argv[2];
if (!file) throw new Error("Usage: image-probe.ts <file.jpg|file.png>");
const contentType = file.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";

const client = new CookidooClient(loadCookidooConfig());

const id = await client.createRecipe("COOKIDOO Image Probe");
console.log("created", id, client.recipeUrl(id));
const path = await client.uploadImage(new Uint8Array(readFileSync(file)), contentType);
console.log("uploaded", path);
await client.patchRecipe(id, { image: path });
const recipe = await client.getRecipe(id);
console.log("read back image:", recipe.image ?? "(none)");
