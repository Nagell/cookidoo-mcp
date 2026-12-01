// Devices the Cookidoo editor offers under "Geräte und Zubehör".
export const DEVICES = ["TM7", "TM6", "TM5"] as const;
export type Device = (typeof DEVICES)[number];

// A recipe without a device list is for the TM7.
export const DEFAULT_DEVICES: Device[] = ["TM7"];
