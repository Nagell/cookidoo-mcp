// What each Thermomix may do: the TM6/TM5 editor hides browning and steaming, and only
// TM6/TM5 have manual Varoma, which the editor stores differently per device.

import { ValidationError } from "./errors.js";

// Browning and steaming exist only on the TM7 (the TM6/TM5 editor hides them).
const TM7_ONLY_MODES = new Set(["browning", "steaming"]);

// Refuses a TM7-only mode when the recipe is also for a TM6 or TM5.
export function assertModeOnDevices(mode: string, tools: readonly string[], at: string): void {
  if (TM7_ONLY_MODES.has(mode) && tools.some((t) => t !== "TM7")) {
    throw new ValidationError(`${at}: the ${mode} mode exists only on the TM7; set tools to ["TM7"]`);
  }
}

// The TM7 editor offers no manual Varoma (only the steaming mode); TM6 and TM5 do.
export function assertManualVaroma(tools: readonly string[], where: string): void {
  if (tools.includes("TM7")) {
    throw new ValidationError(`${where}: manual Varoma is not available on the TM7; use the steaming mode, or set tools to TM6/TM5 only`);
  }
}

// Varoma as the editor writes it: with "C" when a TM6 is selected, without a unit for TM5 only.
export function varomaTemperature(tools: readonly string[]): { value: "varoma"; unit?: "C" } {
  return tools.includes("TM6") ? { value: "varoma", unit: "C" } : { value: "varoma" };
}
