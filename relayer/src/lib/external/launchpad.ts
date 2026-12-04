import { createPublicClient, defineChain, http, keccak256, parseAbi, toBytes, zeroAddress } from "viem";
import ServiceConfig from "../../constants/config";

/** X Layer mainnet, as viem needs it. */
export const xLayer = defineChain({
  id: ServiceConfig.chain.chainId,
  name: "X Layer",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: { default: { http: [ServiceConfig.chain.rpcUrl] } },
});

/** Only the Launchpad functions the relayer reads (see contracts/src/Launchpad.sol). */
export const launchpadAbi = parseAbi([
  "function ownerOfFolder(string folder) view returns (address)",
  "function siteOf(address user) view returns (string)",
  "function dailyLaunchCap() view returns (uint32)",
  "function dailyUpdateCap() view returns (uint32)",
  "function maxSiteBytes() view returns (uint32)",
  "function launchesOn(uint256 day) view returns (uint32)",
  "function updatesOn(bytes32 folderKey, uint256 day) view returns (uint32)",
]);

/** The part of a viem client this module uses, so tests can pass a stand-in. */
export interface ChainReader {
  readContract(args: { address: `0x${string}`; abi: typeof launchpadAbi; functionName: string; args?: readonly unknown[] }): Promise<unknown>;
  getBlock(): Promise<{ timestamp: bigint }>;
}

export interface Limits {
  dailyLaunchCap: number;
  dailyUpdateCap: number;
  maxSiteBytes: number;
}

const SECONDS_PER_DAY = 86_400n;

/** The contract keys each folder by keccak256 of its name. */
export const folderKey = (folder: string): `0x${string}` => keccak256(toBytes(folder));

/** Reads from the Launchpad contract. Read-only: holds no key, sends nothing. */
export class LaunchpadReader {
  private limits?: Limits; // fixed at deploy, so read once

  constructor(
    private readonly client: ChainReader,
    private readonly address: `0x${string}` = ServiceConfig.chain.launchpadAddress as `0x${string}`,
  ) {}

  private read<T>(functionName: string, args?: readonly unknown[]): Promise<T> {
    return this.client.readContract({ address: this.address, abi: launchpadAbi, functionName, args }) as Promise<T>;
  }

  /** Owner of a folder, or null if nobody has it. */
  async folderOwner(folder: string): Promise<`0x${string}` | null> {
    const owner = await this.read<`0x${string}`>("ownerOfFolder", [folder]);
    return owner === zeroAddress ? null : owner;
  }

  /** The folder a wallet owns, or null if it has no site yet (one free site per wallet). */
  async siteOf(user: `0x${string}`): Promise<string | null> {
    const folder = await this.read<string>("siteOf", [user]);
    return folder === "" ? null : folder;
  }

  async getLimits(): Promise<Limits> {
    if (!this.limits) {
      const [launch, update, bytes] = await Promise.all([
        this.read<number>("dailyLaunchCap"),
        this.read<number>("dailyUpdateCap"),
        this.read<number>("maxSiteBytes"),
      ]);
      this.limits = { dailyLaunchCap: Number(launch), dailyUpdateCap: Number(update), maxSiteBytes: Number(bytes) };
    }
    return this.limits;
  }

  /** The contract's "day": the chain's latest block time divided by 86,400 (days since 1970, UTC). */
  async currentDay(): Promise<bigint> {
    const block = await this.client.getBlock();
    return block.timestamp / SECONDS_PER_DAY;
  }

  async launchesOn(day: bigint): Promise<number> {
    return Number(await this.read<number>("launchesOn", [day]));
  }

  async updatesOn(folder: string, day: bigint): Promise<number> {
    return Number(await this.read<number>("updatesOn", [folderKey(folder), day]));
  }
}

let reader: LaunchpadReader | undefined;

/** The shared reader, created on first use against the configured RPC. */
export const getLaunchpadReader = (): LaunchpadReader => {
  if (!reader) {
    const client = createPublicClient({ chain: xLayer, transport: http(ServiceConfig.chain.rpcUrl) });
    reader = new LaunchpadReader(client as unknown as ChainReader);
  }
  return reader;
};

/** Tests use this to swap in a stand-in chain. */
export const setLaunchpadReader = (r: LaunchpadReader | undefined): void => {
  reader = r;
};
