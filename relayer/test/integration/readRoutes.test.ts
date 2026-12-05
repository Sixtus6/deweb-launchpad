import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../src/index";
import { LaunchpadReader, setLaunchpadReader } from "../../src/lib/external/launchpad";
import { fakeChain } from "../helpers/fakeChain";

const TESTER = "0xE91AB664De2C9109cBB4532864c84c0a15201077" as const;
afterEach(() => setLaunchpadReader(undefined));

describe("GET /v2/site/:folder", () => {
  it("shows the owner and link of a taken folder", async () => {
    setLaunchpadReader(new LaunchpadReader(fakeChain({ owners: { hello: TESTER } })));
    const res = await request(app).get("/v2/site/hello");
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ folder: "hello", taken: true, owner: TESTER, url: "https://10-2-101.tapekit.org/hello/" });
  });

  it("shows a free folder as not taken", async () => {
    setLaunchpadReader(new LaunchpadReader(fakeChain({})));
    const res = await request(app).get("/v2/site/my-shop");
    expect(res.body.data).toEqual({ folder: "my-shop", taken: false, owner: null, url: null });
  });

  it("refuses folder names the contract would refuse", async () => {
    setLaunchpadReader(new LaunchpadReader(fakeChain({})));
    for (const bad of ["ab", "Tolu", "-tolu", "tolu-", "to_lu"]) {
      const res = await request(app).get(`/v2/site/${bad}`);
      expect(res.status, bad).toBe(400);
    }
  });

  it("answers 500 with the standard envelope if the chain cannot be reached", async () => {
    setLaunchpadReader(new LaunchpadReader(fakeChain({ fail: true })));
    const res = await request(app).get("/v2/site/hello");
    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ code: 500, success: false });
  });
});

describe("GET /v2/limits", () => {
  it("shows the fixed limits and today's free launches left", async () => {
    setLaunchpadReader(new LaunchpadReader(fakeChain({ launchesToday: 3, timestamp: 86_400n * 20_791n + 100n })));
    const res = await request(app).get("/v2/limits");
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      dailyLaunchCap: 10,
      dailyUpdateCap: 5,
      maxSiteBytes: 500000,
      domainVersion: "1",
      pro: null,
      launchesToday: 3,
      launchesLeftToday: 7,
      resetsAt: new Date(86_400 * 20_792 * 1000).toISOString(),
    });
  });
});

describe("GET /v2/owner/:address", () => {
  it("shows the site a wallet owns", async () => {
    setLaunchpadReader(new LaunchpadReader(fakeChain({ owners: { hello: TESTER } })));
    const res = await request(app).get(`/v2/owner/${TESTER}`);
    expect(res.body.data).toEqual({
      address: TESTER,
      folder: "hello",
      url: "https://10-2-101.tapekit.org/hello/",
      plan: { pro: false, proUntil: 0, maxSiteBytes: 500000, dailyUpdateCap: 5 },
    });
  });

  it("on Launchpad v2 shows a wallet's Pro plan and its bigger limits", async () => {
    const now = 1_796_350_000n;
    setLaunchpadReader(new LaunchpadReader(fakeChain({ owners: { hello: TESTER }, timestamp: now, v2: { proUntil: { [TESTER]: now + 86_400n } } })));
    const res = await request(app).get(`/v2/owner/${TESTER}`);
    expect(res.body.data.plan).toEqual({ pro: true, proUntil: Number(now + 86_400n), maxSiteBytes: 1000000, dailyUpdateCap: 10 });
    const limits = await request(app).get("/v2/limits");
    expect(limits.body.data.domainVersion).toBe("2");
    expect(limits.body.data.pro).toEqual({ priceWei: "50000000000000000", periodDays: 30, maxSiteBytes: 1000000, dailyUpdateCap: 10 });
  });

  it("shows null for a wallet without a site, and refuses a bad address", async () => {
    setLaunchpadReader(new LaunchpadReader(fakeChain({})));
    const res = await request(app).get("/v2/owner/0x00000000000000000000000000000000000000aa");
    expect(res.body.data).toMatchObject({ folder: null, url: null });
    expect((await request(app).get("/v2/owner/0x12")).status).toBe(400);
  });
});

