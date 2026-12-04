import { readFileSync } from "fs";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../src/index";
import { setHubReader } from "../../src/lib/external/hub";
import { setChainWriter } from "../../src/lib/external/launchpadWriter";
import { checkSealedPayload, endpointOf, ZERO_REF } from "../../src/lib/contact/hub";
import { resetContactCount } from "../../src/routes/service/contact";
import contactLimiterMD from "../../src/routes/middleware/header/contactLimiterMD";
import { fakeHub, INBOX_CONTAINER, MAILROOM_CONTAINER, OWNER } from "../helpers/fakeHub";
import { fakeWriter } from "../helpers/fakeWriter";

/** Real TapeSend payloads from the official TAP-10 test vectors. */
const P = JSON.parse(readFileSync(join(__dirname, "../fixtures/tapesend-payloads.json"), "utf8"));
const bytes = (hex: string) => new Uint8Array(Buffer.from(hex.slice(2), "hex"));

beforeEach(async () => {
  resetContactCount();
  await contactLimiterMD.resetKey("::ffff:127.0.0.1");
  await contactLimiterMD.resetKey("127.0.0.1");
  await contactLimiterMD.resetKey("::1");
});
afterEach(() => {
  setHubReader(undefined);
  setChainWriter(undefined);
});

describe("checkSealedPayload", () => {
  it("accepts a real sealed message", () => expect(checkSealedPayload(bytes(P.sealed))).toBeNull());
  it("refuses a public (readable) message", () => expect(checkSealedPayload(bytes(P.public))).toMatch(/only sealed/));
  it("refuses 0 or 17 key slots", () => {
    expect(checkSealedPayload(bytes(P.zeroSlots))).toMatch(/sealed to the inbox key/);
    expect(checkSealedPayload(bytes(P.seventeenSlots))).toMatch(/sealed to the inbox key/);
  });
  it("refuses an unknown version, empty and oversized payloads", () => {
    expect(checkSealedPayload(bytes(P.unknownVersion))).toMatch(/not a TapeSend v2/);
    expect(checkSealedPayload(new Uint8Array())).toMatch(/empty/);
    expect(checkSealedPayload(new Uint8Array(16_001))).toMatch(/too large/);
  });
  it("builds endpoint ids like the Hub (uint32 0 | uint64 chainId | container)", () => {
    expect(endpointOf(INBOX_CONTAINER)).toBe(`0x00000000${(196).toString(16).padStart(16, "0")}${INBOX_CONTAINER.slice(2)}`);
  });
});

describe("GET /v2/contact/key", () => {
  it("returns the inbox key and says sending works", async () => {
    setHubReader(fakeHub());
    setChainWriter(fakeWriter());
    const res = await request(app).get("/v2/contact/key");
    expect(res.status).toBe(200);
    expect(res.body.data.canSend).toBe(true);
    expect(res.body.data.inbox.endpoint).toBe(endpointOf(INBOX_CONTAINER));
    expect(res.body.data.inbox.holder).toBe(OWNER);
    expect(res.body.data.inbox.key).toBe(`0x${"5a".repeat(32)}`);
    expect(res.body.data.mailroom.endpoint).toBe(endpointOf(MAILROOM_CONTAINER));
    expect(res.body.data.messagesLeftToday).toBe(50);
  });

  it("accepts the Hub implementation found live on X Layer (0xf6b8…)", async () => {
    setHubReader(fakeHub({ implementation: "0xf6b86f44bD039bACc8D3670971D556202d579261" }));
    setChainWriter(fakeWriter());
    const res = await request(app).get("/v2/contact/key");
    expect(res.body.data.hubImplementationOk).toBe(true);
    expect(res.body.data.canSend).toBe(true);
  });

  it("explains why it cannot send: no key, mailroom not ours, unknown Hub code", async () => {
    setHubReader(fakeHub({ inboxKey: false, mailroomHolder: OWNER, implementation: "0x0000000000000000000000000000000000000bad" }));
    setChainWriter(fakeWriter());
    const res = await request(app).get("/v2/contact/key");
    expect(res.body.data.canSend).toBe(false);
    expect(res.body.data.inbox.key).toBeNull();
    expect(res.body.data.problems.join(" ")).toMatch(/no usable key/);
    expect(res.body.data.problems.join(" ")).toMatch(/mailroom is not ready/);
    expect(res.body.data.problems.join(" ")).toMatch(/implementation/);
  });
});

describe("POST /v2/contact", () => {
  it("delivers a sealed message from the mailroom to the inbox", async () => {
    setHubReader(fakeHub());
    const w = fakeWriter();
    setChainWriter(w);
    const res = await request(app).post("/v2/contact").send({ payload: P.sealed });
    expect(res.status).toBe(200);
    expect(res.body.data.message).toMatch(/delivered/);
    expect(w.messages).toEqual([{ to: endpointOf(INBOX_CONTAINER), payload: P.sealed }]);
  });

  it("refuses public messages and bad bodies without sending", async () => {
    setHubReader(fakeHub());
    const w = fakeWriter();
    setChainWriter(w);
    expect((await request(app).post("/v2/contact").send({ payload: P.public })).status).toBe(400);
    expect((await request(app).post("/v2/contact").send({ payload: "hello" })).status).toBe(400);
    expect((await request(app).post("/v2/contact").send({})).status).toBe(400);
    expect(w.messages).toHaveLength(0);
  });

  it("does not send while the inbox has no key", async () => {
    setHubReader(fakeHub({ inboxKey: false }));
    const w = fakeWriter();
    setChainWriter(w);
    const res = await request(app).post("/v2/contact").send({ payload: P.sealed });
    expect(res.status).toBe(400);
    expect(w.messages).toHaveLength(0);
  });

  it("allows only a few messages per visitor per hour", async () => {
    setHubReader(fakeHub());
    setChainWriter(fakeWriter());
    for (let i = 0; i < 3; i++) expect((await request(app).post("/v2/contact").send({ payload: P.sealed })).status).toBe(200);
    const fourth = await request(app).post("/v2/contact").send({ payload: P.sealed });
    expect(fourth.status).toBe(429);
    expect(fourth.body.data.errors).toMatch(/try again in an hour/);
  });

  it("is switched off without a relayer wallet", async () => {
    setHubReader(fakeHub());
    setChainWriter(null);
    expect((await request(app).post("/v2/contact").send({ payload: P.sealed })).status).toBe(503);
  });
});

describe("GET /v2/contact/inbox", () => {
  it("returns the encrypted messages with their check against the Hub's digest", async () => {
    const item = {
      index: 0,
      from: MAILROOM_CONTAINER,
      blockNumber: 1,
      timestamp: 2,
      ref: ZERO_REF,
      payload: P.sealed,
      verified: true,
    };
    setHubReader(fakeHub({ items: [item] }));
    const res = await request(app).get("/v2/contact/inbox?start=0&limit=10");
    expect(res.status).toBe(200);
    expect(res.body.data.count).toBe(1);
    expect(res.body.data.items[0].payload).toBe(P.sealed);
    expect(res.body.data.mailroomEndpoint).toBe(endpointOf(MAILROOM_CONTAINER));
  });
});
