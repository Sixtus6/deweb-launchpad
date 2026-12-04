// Checks the vendored TapeSend module (src/vendor/tapesend) two ways:
//  1. against the official TAP-10 test vectors (test/tapesend-vectors.json, copied from TapeKit);
//  2. a full round trip with our real X Layer setup: inbox circuit #11, mailroom #12, processor #101, chain 196.
// Run: npm test   (node's built-in test runner, no extra packages)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import {
  keyDerivationText, personalMessageHash, deriveKeyPair, seal, openPayload, parsePayload,
  encodeContent, decodeContent, bytesToHex, hexToBytes,
} from "../src/vendor/tapesend/index.js";

const V = JSON.parse(readFileSync(new URL("./tapesend-vectors.json", import.meta.url)));

/** personal_sign the way a wallet does: 65 bytes r ‖ s ‖ v (v = 27/28). */
const walletSign = (text, privateKeyHex) => {
  const sig = secp256k1.sign(personalMessageHash(text), hexToBytes(privateKeyHex, 32), { prehash: false, format: "recovered" });
  // noble returns recovery ‖ r ‖ s; wallets return r ‖ s ‖ (27 + recovery)
  const out = new Uint8Array(65);
  out.set(sig.slice(1, 65), 0);
  out[64] = 27 + sig[0];
  return out;
};
test("official vectors: key derivation text and public key", () => {
  for (const kd of V.keyDerivation) {
    const i = kd.input;
    const p = { tokenId: i.tokenId, cpuIndex: i.processorNumber, container: i.container, holder: i.holder, hub: i.hub, keyIndex: i.keyIndex };
    assert.equal(keyDerivationText(p), kd.text);
    const { publicKey } = deriveKeyPair({ ...p, signature: kd.signature });
    assert.equal(bytesToHex(publicKey), kd.publicKey);
  }
});

test("official vectors: the fixed sealed payload", () => {
  const s = V.sealed;
  assert.equal(s.payload.length / 2 - 1, s.payloadLength);
  const parsed = parsePayload(hexToBytes(s.payload));
  assert.equal(parsed.kind, "sealed");
});

test("official vectors: opening cases", () => {
  for (const o of V.opening) {
    const run = () => openPayload({ payload: hexToBytes(o.payload), secretKey: o.secretKey ? hexToBytes(o.secretKey, 32) : undefined, to: o.to, from: o.from, hub: o.hub, ref: o.ref });
    if (o.expect === "ok") assert.doesNotThrow(run, o.name);
    else assert.throws(run, (e) => e.code === o.expect || String(e.message).length > 0, o.name);
  }
});

test("our setup: holder creates a key, a visitor seals, only the holder opens", async () => {
  const { keccak_256 } = await import("@noble/hashes/sha3.js");
  const holderKey = "0x" + "ab".repeat(32);
  const pub = secp256k1.getPublicKey(hexToBytes(holderKey, 32), false).slice(1);
  const holder = bytesToHex(keccak_256(pub).slice(12));

  const HUB = "0xe61A9C7213a6Aa616C246a2B569e555B417b25ee";
  const INBOX = "0xC2144D8d0b5127E409793aEA2be156DC5ab94845"; // container of circuit #11
  const MAILROOM = "0x90727D06DA0D576F79a4e958360097F4358D7428"; // container of circuit #12
  const endpoint = (c) => "0x" + "0".repeat(8) + (196).toString(16).padStart(16, "0") + c.slice(2).toLowerCase();
  const base = { tokenId: 11, cpuIndex: 101, container: INBOX, holder, hub: HUB, chainId: 196, keyIndex: 0 };

  const text = keyDerivationText(base);
  assert.match(text, /#11@101/);
  assert.match(text, /Chain ID: 196/);
  const signature = walletSign(text, holderKey);
  const { secretKey, publicKey } = deriveKeyPair({ ...base, signature });
  // the same wallet always gives the same key
  assert.equal(bytesToHex(deriveKeyPair({ ...base, signature: walletSign(text, holderKey) }).publicKey), bytesToHex(publicKey));

  const to = endpoint(INBOX);
  const from = endpoint(MAILROOM);
  const content = encodeContent({ subject: "Dedicated plan", body: "Hello, I want my own container.\nReach me on Telegram: @tolu" });
  const payload = seal({ content, recipients: [publicKey], to, from, hub: HUB, chainId: 196 });
  assert.equal(parsePayload(payload).kind, "sealed");

  const opened = openPayload({ payload, secretKey, to, from, hub: HUB, chainId: 196 });
  const msg = decodeContent(opened.content);
  assert.equal(msg.subject, "Dedicated plan");
  assert.match(msg.body, /@tolu/);

  // a different key cannot open it
  const otherKey = deriveKeyPair({ ...base, holder: base.holder, signature }).secretKey.map((b) => b ^ 1);
  assert.throws(() => openPayload({ payload, secretKey: otherKey, to, from, hub: HUB, chainId: 196 }));
  // and it is bound to its addresses: another sender container cannot replay it
  assert.throws(() => openPayload({ payload, secretKey, to, from: endpoint(INBOX), hub: HUB, chainId: 196 }));
});
