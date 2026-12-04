import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../src/index";
import { setChainWriter } from "../../src/lib/external/launchpadWriter";
import { fakeWriter } from "../helpers/fakeWriter";

describe("GET /v2/status", () => {
  it("returns the status envelope with our contract details", async () => {
    const res = await request(app).get("/v2/status");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      message: "service is up and running",
      chainId: 196,
      launchpad: "0x4F30F16cAd309Ba59dCfF3971A8e43B9A2F8C16b",
      circuitId: 10,
    });
    expect(res.headers["x-request-id"]).toBeTruthy();
  });

  it("answers unknown routes with the 404 envelope", async () => {
    const res = await request(app).get("/v2/nope");
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ code: 404, success: false });
  });

  it("allows the TapeKit gateway origin and refuses others", async () => {
    const ok = await request(app).get("/v2/status").set("Origin", "https://10-2-101.tapekit.org");
    expect(ok.headers["access-control-allow-origin"]).toBe("https://10-2-101.tapekit.org");
    const bad = await request(app).get("/v2/status").set("Origin", "https://evil.example");
    expect(bad.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("shows sending as off when no relayer wallet is configured", async () => {
    setChainWriter(null);
    const res = await request(app).get("/v2/status");
    expect(res.body.data.relayer).toEqual({ sending: false, address: null, balanceOkb: null, smallLaunchesLeft: null });
    setChainWriter(undefined);
  });

  it("shows the relayer wallet's address and balance, never its key", async () => {
    setChainWriter(fakeWriter());
    const res = await request(app).get("/v2/status");
    expect(res.body.data.relayer).toEqual({ sending: true, address: "0x2ff3a4b08c4ccfa0a26933cfee30c0b12ac49b22", balanceOkb: 0.01, smallLaunchesLeft: 500 });
    expect(JSON.stringify(res.body)).not.toMatch(/[0-9a-f]{64}/i);
    setChainWriter(undefined);
  });
});
