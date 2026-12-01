// Recipe metadata (times, devices, yield, hints) checked and mapped to the PATCH fields.

import type { PatchFields } from "../cookidoo/client.js";
import type { Device } from "../constants/devices.js";
import type { YIELD_UNITS } from "../constants/cookidoo.js";
import { ValidationError } from "./errors.js";

export interface Metadata {
  prep_time_s?: number;
  total_time_s?: number;
  yield?: { value: number; unit: (typeof YIELD_UNITS)[number] };
  hints?: string[];
  tools?: Device[];
}

// Times must come as a pair with prep ≤ total; cook time is the difference.
export function metadataFields(m: Metadata): PatchFields {
  const fields: PatchFields = {};
  if ((m.prep_time_s === undefined) !== (m.total_time_s === undefined)) throw new ValidationError("prep_time_s and total_time_s must be sent together");
  if (m.prep_time_s !== undefined && m.total_time_s !== undefined) {
    if (m.prep_time_s > m.total_time_s) throw new ValidationError("prep_time_s must not exceed total_time_s");
    fields.prepTime = m.prep_time_s;
    fields.cookTime = m.total_time_s - m.prep_time_s;
    fields.totalTime = m.total_time_s;
  }
  if (m.tools) fields.tools = [...new Set(m.tools)];
  if (m.yield) fields.yield = { value: m.yield.value, unitText: m.yield.unit };
  if (m.hints) fields.hints = m.hints.join("\n");
  return fields;
}
