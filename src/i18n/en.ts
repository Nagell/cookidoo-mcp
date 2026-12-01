// English: the texts the Cookidoo editor writes on cookidoo.co.uk (en-GB), plus our own credit and guide wording.
// A new language is a copy of this file filled from the editor page
// https://cookidoo.<cc>/created-recipes/<locale>/<id>/edit/ingredients-and-preparation-steps?active=steps
// (see openspec/changes/archive/2026-12-01-add-modes-images-and-labels/editor-inventory.md,
// "Where the editor's texts come from"), plus one entry in TABLES in index.ts.

import type { Labels } from "./types.js";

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
  credit: { image: "Image", photo: "Photo", by: "by", source: "Source" },
  // Examples for the tool guide, as the editor writes them.
  examples: {
    labels: '"3 sec/speed 5", "5 min/120°C/speed 1"',
    reverse: '"15 min/100°C/reverse/speed 1"',
    soft: '"speed soft" ("gentle")',
    stored: '"15 min/100°C/\uE003/speed 1" and "…/speed \uE002"',
    chip: '"2 onions, halved"',
    chipShort: '{"ingredient": "2 onions, halved", "text": "onions"}',
    oneAction: '"… place in the mixing bowl and chop 3 sec/speed 5"',
    parts: '("100 g butter, for the dough" / "50 g butter, for the glaze") and name the part in the step text ("For the glaze: …")',
  },
};
