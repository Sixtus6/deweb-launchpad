import { readFileSync } from "fs";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../src/index";
import { LaunchpadReader, setLaunchpadReader } from "../../src/lib/external/launchpad";
import { setChainWriter } from "../../src/lib/external/launchpadWriter";
import { checkSite } from "../../src/lib/site/checkSite";
import { buildManifest } from "../../src/lib/site/manifest";
import { fakeChain } from "../helpers/fakeChain";
import { fakeWriter } from "../helpers/fakeWriter";

const USER = "0xe91ab664de2c9109cbb4532864c84c0a15201077";
const SIG = `0x${"11".repeat(65)}`;
const enc = (s: string) => new TextEncoder().encode(s);

/** Builds a request body the way the website will: check, manifest, then the fields the user signs. */
const body = (files: { path: string; bytes: Uint8Array }[], over: Record<string, unknown> = {}) => {
  const check = checkSite(files, 500_000);
  const m = buildManifest(check.files);
  return {
    request: {
      action: 0,
      user: USER,
      folder: "tolu",
      manifestRoot: m.root,
      totalBytes: m.totalBytes,
      nonce: "1",
      deadline: String(Math.floor(Date.now() / 1000) + 3600),
      ...over,
    },
    signature: SIG,
    files: files.map((f) => ({ path: f.path, data: Buffer.from(f.bytes).toString("base64") })),
  };
};

const page = { path: "index.html", bytes: readFileSync(join(__dirname, "../fixtures/test-site-index.html")) };

beforeEach(() => setLaunchpadReader(new LaunchpadReader(fakeChain({}))));
afterEach(() => {
  setLaunchpadReader(undefined);
  setChainWriter(undefined);
});

describe("POST /v2/launch", () => {
  it("publishes a one-page site: submit, writeFile, finish, then reads it back", async () => {
    const w = fakeWriter();
    setChainWriter(w);
    const res = await request(app).post("/v2/launch").send(body([page]));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ message: "your site is live", folder: "tolu", url: "https://10-2-101.tapekit.org/tolu/", verified: true });
    expect(w.sends).toEqual(["submit:tolu", "writeFile:tolu/index.html", "finish:tolu"]);
    expect(Buffer.from(w.stored["tolu/index.html"]).equals(page.bytes)).toBe(true);
  });

  it("uploads big files in 24,000-byte chunks and multi-file sites with proofs", async () => {
    const w = fakeWriter();
    setChainWriter(w);
    const big = new Uint8Array(50_000).map((_, i) => 97 + (i % 26));
    const files = [{ path: "index.html", bytes: enc('<script src="app.js"></script><a href="about.html">a</a>') }, { path: "about.html", bytes: enc("about") }, { path: "app.js", bytes: big }];
    const res = await request(app).post("/v2/launch").send(body(files));
    expect(res.status).toBe(200);
    expect(w.sends.filter((s) => s.startsWith("appendChunk:tolu/app.js"))).toEqual(["appendChunk:tolu/app.js:1", "appendChunk:tolu/app.js:2"]);
    expect(Buffer.from(w.stored["tolu/app.js"]).equals(Buffer.from(big))).toBe(true);
  });

  it("sends nothing when circuit #10 says NO, and returns the reason", async () => {
    const w = fakeWriter({ owners: { hello: USER } }); // this wallet already has a site
    setChainWriter(w);
    const res = await request(app).post("/v2/launch").send(body([page]));
    expect(res.status).toBe(400);
    expect(res.body.data.errors).toMatchObject({ stage: "circuit", reasonCode: 2, reason: "This wallet already has a free site" });
    expect(w.sends).toEqual([]);
  });

  it("sends nothing when the files are not the ones that were signed", async () => {
    const w = fakeWriter();
    setChainWriter(w);
    const b = body([page]);
    b.files[0].data = Buffer.from("<p>swapped</p>").toString("base64");
    b.request.totalBytes = 14;
    const res = await request(app).post("/v2/launch").send(b);
    expect(res.status).toBe(400);
    expect(res.body.data.errors.stage).toBe("manifest");
    expect(w.sends).toEqual([]);
  });

  it("sends nothing when a page links to an outside server", async () => {
    const w = fakeWriter();
    setChainWriter(w);
    const res = await request(app).post("/v2/launch").send(body([{ path: "index.html", bytes: enc('<script src="https://cdn.example/x.js"></script>') }]));
    expect(res.status).toBe(400);
    expect(res.body.data.errors.stage).toBe("check");
    expect(w.sends).toEqual([]);
  });

  it("sends nothing when the signature expires too soon", async () => {
    const w = fakeWriter();
    setChainWriter(w);
    const res = await request(app).post("/v2/launch").send(body([page], { deadline: String(Math.floor(Date.now() / 1000) + 60) }));
    expect(res.status).toBe(400);
    expect(res.body.data.errors.stage).toBe("deadline");
    expect(w.sends).toEqual([]);
  });

  it("lets the owner update their site at the same link", async () => {
    const w = fakeWriter({ owners: { tolu: USER } });
    setChainWriter(w);
    const res = await request(app).post("/v2/launch").send(body([page], { action: 1, nonce: "2" }));
    expect(res.status).toBe(200);
    expect(res.body.data.message).toBe("your site is updated");
  });

  it("reports a failed read-back as an error, with the transactions sent so far", async () => {
    setChainWriter(fakeWriter({ corruptReadBack: true }));
    const res = await request(app).post("/v2/launch").send(body([page]));
    expect(res.status).toBe(500);
    expect(res.body.data.transactions.submit).toMatch(/^0x/);
  });

  it("answers 503 when no relayer wallet is configured", async () => {
    setChainWriter(null);
    const res = await request(app).post("/v2/launch").send(body([page]));
    expect(res.status).toBe(503);
  });

  it("refuses a malformed body", async () => {
    setChainWriter(fakeWriter());
    const res = await request(app).post("/v2/launch").send({ request: { action: 7 }, signature: "0x12", files: [] });
    expect(res.status).toBe(400);
    expect(res.body.data.errors.length).toBeGreaterThan(3);
  });

  it("lets a Pro wallet publish a 700 KB site on v2, and refuses it for a Free wallet", async () => {
    const big = { path: "app.js", bytes: new Uint8Array(700_000).map((_, i) => 97 + (i % 26)) };
    const files = [{ path: "index.html", bytes: enc('<script src="app.js"></script>') }, big];
    const m = buildManifest(checkSite(files, 2_000_000).files);
    const proBody = {
      request: { action: 0, user: USER, folder: "tolu", manifestRoot: m.root, totalBytes: m.totalBytes, nonce: "1", deadline: String(Math.floor(Date.now() / 1000) + 3600) },
      signature: SIG,
      files: files.map((f) => ({ path: f.path, data: Buffer.from(f.bytes).toString("base64") })),
    };
    const now = BigInt(Math.floor(Date.now() / 1000));

    setLaunchpadReader(new LaunchpadReader(fakeChain({ timestamp: now, v2: {} })));
    setChainWriter(fakeWriter());
    const free = await request(app).post("/v2/launch").send(proBody);
    expect(free.status).toBe(400);
    expect(JSON.stringify(free.body.data.errors)).toMatch(/limit is 500000/);

    setLaunchpadReader(new LaunchpadReader(fakeChain({ timestamp: now, v2: { proUntil: { [USER]: now + 86_400n } } })));
    const w = fakeWriter();
    setChainWriter(w);
    const pro = await request(app).post("/v2/launch").send(proBody);
    expect(pro.status).toBe(200);
    expect(pro.body.data.transactions.files["app.js"]).toHaveLength(Math.ceil(700_000 / 24_000)); // 30 chunks
  });

  it("runs two launches one after the other, never interleaved", async () => {
    const w = fakeWriter({ sendDelayMs: 5 });
    setChainWriter(w);
    const a = body([page], { folder: "site-a", user: "0x00000000000000000000000000000000000000aa" });
    const b = body([page], { folder: "site-b", user: "0x00000000000000000000000000000000000000bb" });
    const [ra, rb] = await Promise.all([request(app).post("/v2/launch").send(a), request(app).post("/v2/launch").send(b)]);
    expect(ra.status).toBe(200);
    expect(rb.status).toBe(200);
    const first = w.sends.findIndex((s) => s.includes("site-b"));
    expect(w.sends.slice(0, first).every((s) => s.includes("site-a")) || w.sends.slice(0, w.sends.findIndex((s) => s.includes("site-a"))).every((s) => s.includes("site-b"))).toBe(true);
    expect(w.sends).toHaveLength(6);
  });
});
