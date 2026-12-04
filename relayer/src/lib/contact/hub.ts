// The DeWEB Hub (TapeSend, TAP-10) as our code sees it. Shared by the relayer and the website pages.
// Functions and events are copied from DeWebHub.sol in TapeOutProtocol/TapeKit (send/contracts/src).
import { encodeFunctionData, keccak256, concat, parseAbi } from "viem";

type Hex = `0x${string}`;

export const HUB_ABI = parseAbi([
  "struct Entry { address from; uint56 blockNumber; uint40 timestamp; bytes32 digest; }",
  "struct KeyView { address container; bytes32 endpoint; bool opened; address current; uint8 suite; uint16 keyIndex; bytes32 key; bool usable; uint32 version; uint64 chains; }",
  "function send(address circuits, uint256 tokenId, bytes32 to, bytes32 ref, bytes payload) returns (uint256 inboxIndex)",
  "function publishKey(address circuits, uint256 tokenId, uint8 suite, uint16 keyIndex, bytes32 key, uint64 chains)",
  "function keyFor(address circuits, uint256 tokenId) view returns (KeyView v)",
  "function inboxCount(bytes32 to) view returns (uint256)",
  "function inboxPage(bytes32 to, uint256 start, uint256 n) view returns (Entry[] page)",
  "event Sent(bytes32 indexed to, address indexed from, bytes32 indexed ref, uint256 inboxIndex, uint256 outboxIndex, bytes payload)",
]);

/** Our TapeSend setup on X Layer (all read back on mainnet; see README). */
export const CONTACT = {
  chainId: 196,
  hub: "0xe61A9C7213a6Aa616C246a2B569e555B417b25ee" as Hex,
  /**
   * Hub implementations we accept on X Layer (the Hub is upgradeable until sealed).
   * 0xdcc5…: the one TapeKit's client and the TAP-10 spec list (v3, since 2026-09-19).
   * 0xf6b8…: found live on 2026-12-04, not yet listed anywhere public. Upgraded by the owner the spec documents
   *          (0x571d…aF15), code size close to v3; accepted on that basis. Override with HUB_IMPLEMENTATIONS.
   */
  hubImplementations: ["0xdcc57797089ebd9f26e686379a4323f353a3f9c6", "0xf6b86f44bd039bacc8d3670971d556202d579261"] as Hex[],
  processor: "0x73153e5fd2Acac604D49d6ca9fea27b750718F22" as Hex,
  cpuIndex: 101,
  /** Receives "Contact us" messages; held by the project owner's wallet. */
  inboxCircuitId: 11,
  /** Sends visitors' messages; held by the relayer wallet. */
  mailroomCircuitId: 12,
  /** X25519, the only key suite the Hub accepts. */
  suite: 1,
  /** Receiving-chains bitmap: bit 2 = X Layer in TapeSend's chain list. */
  xLayerOnlyChains: 4n,
  maxPayload: 16_000,
} as const;

/** EIP-1967 slot where a proxy keeps its implementation address. */
export const IMPLEMENTATION_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc" as Hex;

export const ZERO_REF = `0x${"0".repeat(64)}` as Hex;

/** Endpoint id: uint32(0) ‖ uint64(chainId) ‖ container (TAP-10 §2.2). */
export const endpointOf = (container: string, chainId: number = CONTACT.chainId): Hex =>
  `0x${"0".repeat(8)}${chainId.toString(16).padStart(16, "0")}${container.slice(2).toLowerCase()}` as Hex;

/** What the Hub stores for each message: keccak256(ref ‖ keccak256(payload)). */
export const digestOf = (ref: Hex, payload: Hex): Hex => keccak256(concat([ref, keccak256(payload)]));

/** Transaction data for publishing the inbox key from the holder's wallet. */
export const encodePublishKey = (publicKey: Hex, keyIndex = 0): Hex =>
  encodeFunctionData({
    abi: HUB_ABI,
    functionName: "publishKey",
    args: [CONTACT.processor, BigInt(CONTACT.inboxCircuitId), CONTACT.suite, keyIndex, publicKey, CONTACT.xLayerOnlyChains],
  });

// Sealed payload layout (TAP-10 §5.3, payload.js): "TS" 0x02 0x01 | E(32) | N(24) | commit(32) | n(1) | n slots of 56 | ciphertext (≥ 16-byte tag)
const PREAMBLE = 93;
const SLOT = 56;
const TAG = 16;
/** Visitors' messages are sealed to the inbox key only (one slot); allow a little room. */
export const MAX_CONTACT_SLOTS = 2;

/**
 * Checks the outside of a message without opening it: right format, sealed (never public text),
 * a sane number of key slots and size. The relayer cannot read the content, by design.
 */
export const checkSealedPayload = (payload: Uint8Array): string | null => {
  if (payload.length === 0) return "the message is empty";
  if (payload.length > CONTACT.maxPayload) return `the message is too large (${payload.length} bytes, at most ${CONTACT.maxPayload})`;
  if (payload.length < 4 || payload[0] !== 0x54 || payload[1] !== 0x53 || payload[2] !== 0x02) return "not a TapeSend v2 payload";
  if (payload[3] !== 0x01) return "only sealed (encrypted) messages are accepted";
  if (payload.length < PREAMBLE) return "the sealed message is cut short";
  const n = payload[92];
  if (n < 1 || n > MAX_CONTACT_SLOTS) return "a contact message must be sealed to the inbox key";
  if (payload.length < PREAMBLE + SLOT * n + TAG) return "the sealed message is cut short";
  return null;
};
