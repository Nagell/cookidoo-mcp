import { CookidooClient } from "../../src/cookidoo/client.js";
import { SITES } from "../../src/cookidoo/sites.js";

// A client for the German site whose token the fake Cookidoo accepts. Where tokens really come
// from is tested in src/accounts/connection-session.test.ts.
export const testClient = () => new CookidooClient(SITES[0]!, { accessToken: async (rejected) => (rejected ? "access-2" : "access-1") });
