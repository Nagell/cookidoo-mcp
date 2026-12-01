// German: the texts the Cookidoo editor writes on cookidoo.de (de-DE), plus our own credit and guide wording.

import type { Labels } from "./types.js";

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
  credit: { image: "Bild", photo: "Foto", by: "von", source: "Quelle" },
  // Examples for the tool guide, as the editor writes them.
  examples: {
    labels: '"3 Sek./Stufe 5", "5 Min./120°C/Stufe 1"',
    reverse: '"15 Min./100°C/Linkslauf/Stufe 1"',
    soft: '"Stufe soft" ("sanft")',
    stored: '"15 Min./100°C/\uE003/Stufe 1" and "…/Stufe \uE002"',
    chip: '"2 Zwiebeln, halbiert"',
    chipShort: '{"ingredient": "2 Zwiebeln, halbiert", "text": "Zwiebeln"}',
    oneAction: '"… in den Mixtopf geben und 3 Sek./Stufe 5 zerkleinern"',
    parts: '("100 g Butter, für den Teig" / "50 g Butter, für die Glasur") and name the part in the step text ("Für die Glasur: …")',
  },
};
