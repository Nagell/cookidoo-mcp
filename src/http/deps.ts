// What the HTTP routes need, and what the bearer check hands over to /mcp.

import type { Connection, AccountStore } from "../accounts/store.js";
import type { ConnectionAccess } from "../auth/access.js";
import type { ServerConfig } from "../config/env.js";
import type { EndpointSource } from "../cookidoo/auth.js";

export interface AppDeps {
  config: ServerConfig;
  // A new one per request, because the time to wait for the database counts per store. Saving
  // refreshed Cookidoo tokens takes one of its own.
  accounts: () => AccountStore;
  // Shared by all requests of an instance: the addresses hold no user data.
  endpoints: EndpointSource;
}

export interface AppEnv {
  Variables: {
    startedAt: number;
    accounts: AccountStore;
    access: ConnectionAccess;
    connection: Connection;
  };
}
