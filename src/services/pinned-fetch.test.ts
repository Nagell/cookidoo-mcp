import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getCACertificates, setDefaultCACertificates, type TLSSocket } from "node:tls";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { pinnedFetch } from "./pinned-fetch.js";

vi.unmock("./pinned-fetch.js");

// A real TLS server on this computer with a certificate for img.example and localhost.
// img.example does not exist in DNS, so a request that arrives has used the given address.
const defaultCa = getCACertificates("default");
let server: Server;
let port: number;
let cert: string;
const seen: Array<{ host?: string; sni?: string | false | null }> = [];

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "pinned-fetch-"));
  const config = join(dir, "openssl.cnf");
  writeFileSync(config, "[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=img.example\n[ext]\nsubjectAltName=DNS:img.example,DNS:localhost\nbasicConstraints=critical,CA:TRUE\n");
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-config", config, "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem")], { stdio: "ignore" });
  const key = readFileSync(join(dir, "key.pem"));
  cert = readFileSync(join(dir, "cert.pem"), "utf8");
  rmSync(dir, { recursive: true });
  setDefaultCACertificates([...defaultCa, cert]);
  server = createServer({ key, cert }, (req, res) => {
    seen.push({ host: req.headers.host, sni: (req.socket as TLSSocket).servername });
    if (req.url === "/hop") res.writeHead(302, { location: "/img" }).end("moved");
    else if (req.url === "/odd") res.writeHead(999).end();
    else if (req.url === "/none") res.writeHead(204).end();
    else if (req.url === "/stall") res.writeHead(200, { "content-type": "image/png" }).write("x");
    else res.writeHead(200, { "content-type": "image/png" }).end("picture");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  port = (server.address() as AddressInfo).port;
});

afterAll(() => {
  setDefaultCACertificates(defaultCa);
  server.closeAllConnections();
  server.close();
});

const get = (path: string, host = "img.example", addresses = ["127.0.0.1"], ms = 3000) =>
  pinnedFetch(new URL(`https://${host}:${port}${path}`), addresses, { headers: {}, signal: AbortSignal.timeout(ms) });

describe("pinnedFetch", () => {
  it("connects to the given address and keeps the host name for TLS and the Host header", async () => {
    const res = await get("/img");
    expect([res.status, res.headers.get("content-type"), await res.text()]).toEqual([200, "image/png", "picture"]);
    expect(seen.at(-1)).toEqual({ host: `img.example:${port}`, sni: "img.example" });
  });

  it("never asks DNS: localhost with another address does not reach this computer's server", async () => {
    const before = seen.length;
    // 127.0.0.2 has no server, while a real lookup of localhost would find the one on 127.0.0.1.
    await expect(get("/img", "localhost", ["127.0.0.2"])).rejects.toThrow();
    await expect(get("/img", "localhost", [])).rejects.toThrow();
    expect(seen.length).toBe(before);
  });

  it("still checks the certificate against the host name", async () => {
    await expect(get("/img", "other.example")).rejects.toMatchObject({ code: "ERR_TLS_CERT_ALTNAME_INVALID" });
    setDefaultCACertificates(defaultCa.slice(0, 1));
    try {
      await expect(get("/img")).rejects.toMatchObject({ code: "DEPTH_ZERO_SELF_SIGNED_CERT" });
    } finally {
      setDefaultCACertificates([...defaultCa, cert]);
    }
  });

  it("returns redirects, and survives answers that Response refuses", async () => {
    const hop = await get("/hop");
    expect([hop.status, hop.headers.get("location")]).toEqual([302, "/img"]);
    await hop.body?.cancel();
    expect((await get("/none")).status).toBe(204);
    await expect(get("/odd")).rejects.toThrow(RangeError);
  });

  it("stops a body that stalls", async () => {
    const res = await get("/stall", undefined, undefined, 300);
    await expect(res.text()).rejects.toThrow();
  });
});
