// The per-language texts the server writes. One file per language fills it (de.ts, en.ts).

import type { ModeName } from "../constants/modes.js";

export type Lang = "de" | "en";

export interface Labels {
  lang: Lang;
  modes: Record<ModeName, string>;
  minutes: string;
  seconds: string;
  // Word in front of the speed, inserted when a soft-stirring symbol has no place yet.
  speed: string;
  // Words of the image credit line in the hints: our own wording, not an editor text, so translate it.
  credit: { image: string; photo: string; by: string; source: string };
  // Examples in the tool guide.
  examples: { labels: string; reverse: string; soft: string; stored: string; chip: string; chipShort: string; oneAction: string; parts: string };
}
