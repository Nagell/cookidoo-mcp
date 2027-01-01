// Links from the chat to the settings page (design D7). The ticket stands behind "#", so a
// browser never sends it in an address; the page posts it.

import { randomUUID } from "node:crypto";
import type { ServerConfig } from "../config/env.js";
import { readAccess, type ConnectionAccess } from "./access.js";
import { seal, unseal, type Keys } from "./tokens.js";

const TICKET_TTL = 15 * 60;

export interface Ticket {
  id: string;
  expiresAt: Date;
  access: ConnectionAccess;
}

export async function createAccountLink(config: ServerConfig, { user, connection, key }: ConnectionAccess): Promise<string> {
  const ticket = await seal(config.keys, "ticket", { jti: randomUUID(), user, connection, key }, { ttlSeconds: TICKET_TTL });
  return `${config.baseUrl}/account/#t=${ticket}`;
}

// Undefined when it is forged or too old. Whether it was used before, only the database knows.
export async function readTicket(keys: Keys, ticket: string): Promise<Ticket | undefined> {
  try {
    const claims = await unseal(keys, "ticket", ticket);
    const access = readAccess(claims);
    if (!access || !claims.jti || !claims.exp) return undefined;
    return { id: `ticket:${claims.jti}`, expiresAt: new Date(claims.exp * 1000), access };
  } catch {
    return undefined;
  }
}
