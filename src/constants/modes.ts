// The seven TM7 modes of the Cookidoo created-recipe editor.

export const MODE_NAMES = ["dough", "turbo", "browning", "steaming", "blend", "warm_up", "rice_cooker"] as const;
export type ModeName = (typeof MODE_NAMES)[number];

// Private-use characters the editor puts after the mode name.
export const MODE_SYMBOLS: Record<ModeName, string> = {
  dough: "",
  turbo: "",
  browning: "",
  steaming: "",
  blend: "",
  warm_up: "",
  rice_cooker: "",
};
