import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cropSquare, downloadImage, findImages, MAX_IMAGE_BYTES } from "./images.js";
import { pinnedFetch } from "./pinned-fetch.js";

const blank = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#c84" }, limitInputPixels: false });

const publicDns = async () => ["93.184.216.34"];
const png = async (width: number, height: number) => new Uint8Array(await sharp({ create: { width, height, channels: 3, background: "#c84" } }).png().toBuffer());

function stubFetch(handler: (url: URL, init?: RequestInit) => Response | Promise<Response>) {
  const mock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => handler(new URL(input instanceof Request ? input.url : input), init));
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("downloadImage", () => {
  it("downloads a public https image", async () => {
    const body = await png(10, 10);
    stubFetch(() => new Response(body, { headers: { "content-type": "image/png" } }));
    expect((await downloadImage("https://img.example/a.png", publicDns)).byteLength).toBe(body.byteLength);
  });

  it("refuses http, private addresses and redirects to another host", async () => {
    stubFetch((url) => (url.pathname === "/hop" ? new Response(null, { status: 302, headers: { location: "https://other.example/x.png" } }) : new Response("x")));
    await expect(downloadImage("http://img.example/a.png", publicDns)).rejects.toThrow(/https/);
    await expect(downloadImage("https://127.0.0.1/a.png", publicDns)).rejects.toThrow(/not a public address/);
    await expect(downloadImage("https://intranet.example/a.png", async () => ["10.0.0.5"])).rejects.toThrow(/not a public address/);
    await expect(downloadImage("https://[::1]/a.png", publicDns)).rejects.toThrow(/not a public address/);
    await expect(downloadImage("https://img.example/hop", publicDns)).rejects.toThrow(/redirects to another host/);
  });

  it("refuses IPv4-mapped, NAT64, 6to4 and other non-public address forms", async () => {
    stubFetch(() => new Response(new Uint8Array([1]), { headers: { "content-type": "image/png" } }));
    for (const host of ["[::ffff:127.0.0.1]", "[::ffff:169.254.169.254]", "[0:0:0:0:0:ffff:7f00:1]", "[::127.0.0.1]", "[64:ff9b::7f00:1]", "[2002:7f00:1::]", "[fec0::1]", "[ff02::1]", "198.18.0.1", "0x7f.1"]) {
      await expect(downloadImage(`https://${host}/a.png`, publicDns), host).rejects.toThrow(/not a public address/);
    }
    await expect(downloadImage("https://dual.example/a.png", async () => ["93.184.216.34", "::ffff:10.0.0.1"])).rejects.toThrow(/not a public address/);
  });

  it("never lets fetch follow redirects, and checks the address again on every hop", async () => {
    const body = await png(4, 4);
    const inits: Array<RequestInit | undefined> = [];
    stubFetch((url, init) => {
      inits.push(init);
      return url.pathname === "/hop" ? new Response(null, { status: 302, headers: { location: "/img.png" } }) : new Response(body, { headers: { "content-type": "image/png" } });
    });
    expect((await downloadImage("https://img.example/hop", publicDns)).byteLength).toBe(body.byteLength);
    expect(inits.every((i) => i?.redirect === "manual")).toBe(true);

    let calls = 0;
    const rebinding = async () => (++calls === 1 ? ["93.184.216.34"] : ["127.0.0.1"]);
    await expect(downloadImage("https://img.example/hop", rebinding)).rejects.toThrow(/not a public address/);
  });

  it("connects to the checked addresses only, whatever DNS answers later", async () => {
    const body = await png(4, 4);
    stubFetch((url) => (url.pathname === "/hop" ? new Response(null, { status: 302, headers: { location: "/img.png" } }) : new Response(body, { headers: { "content-type": "image/png" } })));
    vi.mocked(pinnedFetch).mockClear();
    const answers = [["93.184.216.34"], ["93.184.216.35", "2606:2800:220:1::1"], ["127.0.0.1"]];
    const lookup = vi.fn(async () => answers.shift()!);
    await downloadImage("https://img.example/hop", lookup);
    // One lookup per hop, and the connection gets exactly its answer.
    expect(lookup).toHaveBeenCalledTimes(2);
    expect(vi.mocked(pinnedFetch).mock.calls.map(([url, addresses]) => [url.pathname, addresses])).toEqual([["/hop", ["93.184.216.34"]], ["/img.png", ["93.184.216.35", "2606:2800:220:1::1"]]]);
  });

  it("refuses an address with a user name or password", async () => {
    await expect(downloadImage("https://me:pw@img.example/a.png", publicDns)).rejects.toThrow(/user name or password/);
  });

  it("gives up when DNS does not answer in time, also after a redirect", async () => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => timeout(50));
    stubFetch(() => new Response(null, { status: 302, headers: { location: "/next" } }));
    const silent = () => new Promise<string[]>(() => undefined);
    await expect(downloadImage("https://img.example/a.png", silent)).rejects.toMatchObject({ name: "TimeoutError" });
    let calls = 0;
    await expect(downloadImage("https://img.example/a.png", () => (++calls === 1 ? publicDns() : silent()))).rejects.toMatchObject({ name: "TimeoutError" });
  });

  it("stops after three redirects", async () => {
    stubFetch(() => new Response(null, { status: 302, headers: { location: "/again" } }));
    await expect(downloadImage("https://img.example/again", publicDns)).rejects.toThrow(/redirects more than 3 times/);
  });

  it("refuses other content types and anything over 10 MB, even without Content-Length", async () => {
    stubFetch(() => new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } }));
    await expect(downloadImage("https://img.example/a.svg", publicDns)).rejects.toThrow(/JPEG, PNG or WebP/);
    const big = new ReadableStream({
      start(c) {
        c.enqueue(new Uint8Array(MAX_IMAGE_BYTES));
        c.enqueue(new Uint8Array(10));
        c.close();
      },
    });
    stubFetch(() => new Response(big, { headers: { "content-type": "image/jpeg" } }));
    await expect(downloadImage("https://img.example/big.jpg", publicDns)).rejects.toThrow(/larger than 10 MB/);
  });
});

describe("cropSquare", () => {
  it("crops to a centred square JPEG of at most 2000 px", async () => {
    const small = await sharp(await cropSquare(await png(300, 200))).metadata();
    expect(small).toMatchObject({ width: 200, height: 200, format: "jpeg" });
    const large = await sharp(await cropSquare(await png(3000, 2400))).metadata();
    expect(large).toMatchObject({ width: 2000, height: 2000 });
  });

  it("turns phone photos upright by their EXIF orientation before cropping", async () => {
    // 400x200, left half red, right half blue, tagged "rotate 90° clockwise" (orientation 6).
    const red = { r: 255, g: 0, b: 0 };
    const tagged = await sharp({ create: { width: 400, height: 200, channels: 3, background: { r: 0, g: 0, b: 255 } } })
      .composite([{ input: { create: { width: 200, height: 200, channels: 3, background: red } }, left: 0, top: 0 }])
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const out = sharp(await cropSquare(new Uint8Array(tagged)));
    expect(await out.metadata()).toMatchObject({ width: 200, height: 200 });
    // Upright it is 200x400 with red on top, so the centred square is the boundary: red above, blue below.
    const { data } = await out.raw().toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) => [...data.subarray((y * 200 + x) * 3, (y * 200 + x) * 3 + 3)];
    expect(pixel(100, 5)[0]).toBeGreaterThan(200);
    expect(pixel(100, 194)[2]).toBeGreaterThan(200);
  });

  it("puts transparent areas on white", async () => {
    const clear = await sharp({ create: { width: 20, height: 20, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    const { data } = await sharp(await cropSquare(new Uint8Array(clear))).raw().toBuffer({ resolveWithObject: true });
    expect([...data.subarray(0, 3)].every((v) => v > 240)).toBe(true);
  });

  it("refuses a small file with too many pixels before decoding it", async () => {
    const bomb = new Uint8Array(await blank(10_000, 6_000).png().toBuffer());
    expect(bomb.byteLength).toBeLessThan(1_000_000);
    await expect(cropSquare(bomb)).rejects.toThrow("The image has too many pixels (10000 × 6000); at most 50 megapixels are possible");
  }, 20_000);

  it("takes the largest photo of a 50-megapixel phone", async () => {
    const photo = new Uint8Array(await blank(8_192, 6_144).jpeg().toBuffer());
    expect(await sharp(await cropSquare(photo)).metadata()).toMatchObject({ width: 2000, height: 2000 });
  }, 20_000);

  it("refuses other formats, whatever they call themselves", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    for (const [name, bytes] of [["svg", svg], ["gif", await blank(10, 10).gif().toBuffer()], ["tiff", await blank(10, 10).tiff().toBuffer()]] as const) {
      await expect(cropSquare(new Uint8Array(bytes)), name).rejects.toThrow(`Image must be JPEG, PNG or WebP, got "${name}"`);
    }
  });

  it("works on one image at a time, and a broken one does not stop the next", async () => {
    const photo = await png(2_000, 2_000);
    let most = 0;
    const watch = () => {
      most = Math.max(most, sharp.counters().process);
    };
    sharp.queue.on("change", watch);
    const timer = setInterval(watch, 1);
    const results = await Promise.allSettled([photo, photo, new Uint8Array([1, 2, 3]), photo, photo].map((bytes) => cropSquare(bytes)));
    clearInterval(timer);
    sharp.queue.off("change", watch);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled", "rejected", "fulfilled", "fulfilled"]);
    expect(most).toBe(1);
  });

  it("rejects bytes that are not an image", async () => {
    await expect(cropSquare(new Uint8Array([1, 2, 3]))).rejects.toThrow(/could not be read/);
  });
});

describe("findImages", () => {
  it("asks Openverse for free licenses only, NC only on request", async () => {
    const urls: URL[] = [];
    stubFetch((url) => {
      urls.push(url);
      return Response.json({ results: [{ url: "https://i/1.jpg", title: "Soup", creator: "Bo", license: "by", license_version: "2.0", license_url: "https://cc/by", foreign_landing_url: "https://src/1" }, { title: "no url" }] });
    });
    expect(await findImages("lentil soup")).toEqual([{ url: "https://i/1.jpg", title: "Soup", creator: "Bo", license: "by", license_version: "2.0", license_url: "https://cc/by", source: "https://src/1" }]);
    await findImages("soup", true);
    expect(urls[0]!.searchParams.get("license")).toBe("cc0,pdm,by,by-sa");
    expect(urls[1]!.searchParams.get("license")).toBe("cc0,pdm,by,by-sa,by-nc,by-nc-sa");
    expect(urls[0]!.searchParams.get("q")).toBe("lentil soup");
  });
});
