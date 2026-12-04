import { createPublicClient, getAddress, http } from "viem";
import ServiceConfig from "../../constants/config";
import { xLayer } from "./launchpad";
import { CONTACT, HUB_ABI, IMPLEMENTATION_SLOT, digestOf } from "../contact/hub";

type Hex = `0x${string}`;

/** keyFor() from the Hub, for one of our circuits. */
export interface KeyInfo {
  container: Hex;
  endpoint: Hex;
  opened: boolean;
  /** The circuit's current holder. */
  holder: Hex;
  /** True only if the published key belongs to the current holder: only then may anyone encrypt to it. */
  usable: boolean;
  key: Hex;
  keyIndex: number;
  version: number;
}

/** One message in an inbox, with its payload checked against the digest the Hub stored. */
export interface InboxItem {
  index: number;
  from: Hex;
  blockNumber: number;
  timestamp: number;
  ref: Hex;
  payload: Hex | null;
  /** True when the payload found in the Sent event matches the Hub's stored digest. */
  verified: boolean;
}

/** Read-only access to the DeWEB Hub. The real one reads X Layer; tests use a stand-in. */
export interface HubReader {
  keyFor(circuitId: number): Promise<KeyInfo>;
  /** The Hub proxy's current implementation address. */
  implementation(): Promise<Hex>;
  inbox(endpoint: Hex, start: number, limit: number): Promise<{ count: number; items: InboxItem[] }>;
}

export class ViemHubReader implements HubReader {
  private readonly pub = createPublicClient({ chain: xLayer, transport: http(ServiceConfig.chain.rpcUrl) });

  async keyFor(circuitId: number): Promise<KeyInfo> {
    const v = await this.pub.readContract({ address: CONTACT.hub, abi: HUB_ABI, functionName: "keyFor", args: [CONTACT.processor, BigInt(circuitId)] });
    return {
      container: v.container,
      endpoint: v.endpoint,
      opened: v.opened,
      holder: v.current,
      usable: v.usable,
      key: v.key,
      keyIndex: Number(v.keyIndex),
      version: Number(v.version),
    };
  }

  async implementation(): Promise<Hex> {
    const word = await this.pub.getStorageAt({ address: CONTACT.hub, slot: IMPLEMENTATION_SLOT });
    return getAddress(`0x${(word ?? "0x").slice(-40).padStart(40, "0")}`);
  }

  async inbox(endpoint: Hex, start: number, limit: number) {
    const count = Number(await this.pub.readContract({ address: CONTACT.hub, abi: HUB_ABI, functionName: "inboxCount", args: [endpoint] }));
    const page = await this.pub.readContract({
      address: CONTACT.hub,
      abi: HUB_ABI,
      functionName: "inboxPage",
      args: [endpoint, BigInt(start), BigInt(limit)],
    });
    const items: InboxItem[] = [];
    for (let k = 0; k < page.length; k++) {
      const e = page[k];
      const index = start + k;
      const block = BigInt(e.blockNumber);
      // the payload lives only in the Sent event of that block; take it from there and check it against the digest
      const logs = await this.pub.getContractEvents({ address: CONTACT.hub, abi: HUB_ABI, eventName: "Sent", args: { to: endpoint }, fromBlock: block, toBlock: block });
      const log = logs.find((l) => Number(l.args.inboxIndex) === index);
      const payload = (log?.args.payload as Hex | undefined) ?? null;
      const ref = (log?.args.ref as Hex | undefined) ?? (`0x${"0".repeat(64)}` as Hex);
      items.push({
        index,
        from: e.from,
        blockNumber: Number(e.blockNumber),
        timestamp: Number(e.timestamp),
        ref,
        payload,
        verified: payload !== null && digestOf(ref, payload).toLowerCase() === e.digest.toLowerCase(),
      });
    }
    return { count, items };
  }
}

let reader: HubReader | undefined;

export const getHubReader = (): HubReader => {
  reader ??= new ViemHubReader();
  return reader;
};

/** Tests use this to swap in a stand-in Hub. */
export const setHubReader = (r: HubReader | undefined): void => {
  reader = r;
};
