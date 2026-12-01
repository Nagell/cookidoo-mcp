// The conventions every recipe tool description carries, in the configured label language.

import type { Labels } from "../i18n/index.js";

// The conventions block both recipe tools carry in their description, with examples in the label language.
export function guide(labels: Labels): string {
  const e = labels.examples;
  return `TM7 conventions:
- One setting per action. Write the label text yourself; the server attaches the setting to that text. Labels follow the Cookidoo editor: ${e.labels}.
- Reverse and soft stirring are set with "reverse": true and "speed": "soft"; those fields drive the machine. The server then fills in the Thermomix symbols in the label: write ${e.reverse} or leave the word out; for soft write ${e.soft} or leave it out. A label that says reverse or soft without the matching field returns a warning. Stored as ${e.stored}.
- Use reverse for stirring without chopping.
- Ingredient chips must match an ingredient line exactly (${e.chip}). To show shorter text in the step, add "text": ${e.chipShort}.
- Keep steps short: one cooking action (setting or mode) per step. Adding ingredients and then one action (${e.oneAction}) is fine; put the next action (e.g. cooking after mixing) in its own step. More than one action per step returns a warning.
- Dishes with several parts: disambiguate repeated ingredients ${e.parts}.
- Put the source and image credit into hints.
- Manual settings: temperatures 37, 40–120 in 5° steps, 98; speeds "soft", 0.5–10 in 0.5 steps, above 6 only without heat; at most 99 minutes.
- Modes: send {"mode": {...}}; the server writes the label. dough (time_s ≤ 20 min), turbo (time_s 0.5/1/2, pulses 1–9), browning (140–160 °C, power gentle/intense, ≤ 30 min), steaming (speed soft–5, accessory varoma/basket/both, ≤ 99 min), blend (speed 6–8, 10 s–5 min), warm_up (temp 37–90, speed soft/1/2), rice_cooker. Use browning for 140–160 °C and steaming for the Varoma.
- Devices: tools defaults to ["TM7"]. Browning and steaming need TM7 only. TM6/TM5-only recipes may use manual "temp": "varoma".`;
}
