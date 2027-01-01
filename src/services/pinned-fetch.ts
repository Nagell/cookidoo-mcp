// A GET that connects only to addresses the caller has already checked.

import { request } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { Readable } from "node:stream";

// fetch would resolve the host name a second time, and that answer could be an internal
// address (DNS rebinding). Here the connection's own lookup returns the checked addresses.
// The host name stays in the URL, so SNI, the Host header and the certificate check use it.
// Redirects are returned, never followed.
export function pinnedFetch(url: URL, addresses: string[], init: { headers: Record<string, string>; signal: AbortSignal }): Promise<Response> {
  const pinned = addresses.map((address) => ({ address, family: isIP(address) }));
  const lookup: LookupFunction = (_host, options, callback) => {
    if (options.all) callback(null, pinned);
    else callback(pinned[0] ? null : new Error("No checked address"), pinned[0]?.address ?? "", pinned[0]?.family);
  };
  return new Promise((resolve, reject) => {
    // agent: false opens a connection of its own, so none opened with another lookup is reused.
    const req = request(url, { agent: false, lookup, signal: init.signal, headers: init.headers }, (res) => {
      try {
        const headers = new Headers();
        for (const name of ["location", "content-type", "content-length"]) {
          const value = res.headers[name];
          if (typeof value === "string") headers.set(name, value);
        }
        const status = res.statusCode ?? 0;
        // Response allows no body with these.
        const empty = status === 204 || status === 205 || status === 304;
        if (empty) res.resume();
        resolve(new Response(empty ? null : (Readable.toWeb(res) as ReadableStream<Uint8Array>), { status, headers }));
      } catch (e) {
        // Throwing here would end the process: a server can send a status or header that Response refuses.
        res.destroy();
        reject(e);
      }
    });
    req.on("error", reject);
    req.end();
  });
}
