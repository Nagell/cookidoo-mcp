// What a sign-in gives access to: one connection of one user, and the key that opens its
// Cookidoo tokens (design D2). Codes, access and refresh tokens, tickets and the cookies of
// the account page carry it, always encrypted.

import { z } from "zod";
import type { Claims } from "./tokens.js";

export const accessSchema = z.object({
  user: z.string().min(1),
  connection: z.string().min(1),
  key: z.string().min(1),
});

export type ConnectionAccess = z.infer<typeof accessSchema>;

// Undefined for a token without a connection, such as one from before there were connections.
export function readAccess(claims: Claims): ConnectionAccess | undefined {
  return accessSchema.safeParse(claims).data;
}
