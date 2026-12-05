import { createPublicClient, defineChain, http, keccak256, parseAbi, toBytes, zeroAddress } from "viem";
import ServiceConfig from "../../constants/config";

/** X Layer mainnet, as viem needs it. */
export const xLayer = defineChain({
  id: ServiceConfig.chain.chainId,
  name: "X Layer",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: { default: { http: [ServiceConfig.chain.rpcUrl] } },
});

/** Only the Launchpad functions the relayer reads (contracts/src/Launchpad.sol and LaunchpadV2.sol). */
export const launchpadAbi = parseAbi([
  "function eip712Domain() view returns (bytes1 fields, string name, string version, uint256 chainId, address verifyingContract, bytes32 salt, uint256[] extensions)",
  "function proPrice() view returns (uint256)",
  "function proMaxSiteBytes() view returns (uint32)",
  "function proDailyUpdateCap() view returns (uint32)",
  "function proUntil(address user) view returns (uint64)",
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

/** Pro settings of Launchpad v2; null on v1, which has no Pro. */
export interface ProTerms {
  priceWei: string;
  periodDays: number;
  maxSiteBytes: number;
  dailyUpdateCap: number;
}

export interface Limits {
  dailyLaunchCap: number;
  dailyUpdateCap: number;
  maxSiteBytes: number;
  /** The contract's EIP-712 version ("1" on v1, "2" on v2): what wallets must sign for. */
  domainVersion: string;
  pro: ProTerms | null;
}

/** One wallet's plan and limits right now. */
export interface AccountPlan {
  pro: boolean;
  /** Unix time Pro ends (0 if never bought). */
  proUntil: number;
  maxSiteBytes: number;
  dailyUpdateCap: number;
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
      const [launch, update, bytes, domain] = await Promise.all([
        this.read<number>("dailyLaunchCap"),
        this.read<number>("dailyUpdateCap"),
        this.read<number>("maxSiteBytes"),
        this.read<readonly unknown[]>("eip712Domain"),
      ]);
      this.limits = {
        dailyLaunchCap: Number(launch),
        dailyUpdateCap: Number(update),
        maxSiteBytes: Number(bytes),
        domainVersion: String(domain[2]),
        pro: await this.readPro(),
      };
    }
    return this.limits;
  }

  /** v2's Pro settings; v1 has no such functions, so it answers null. */
  private async readPro(): Promise<ProTerms | null> {
    try {
      const [price, bytes, cap] = await Promise.all([
        this.read<bigint>("proPrice"),
        this.read<number>("proMaxSiteBytes"),
        this.read<number>("proDailyUpdateCap"),
      ]);
      return { priceWei: BigInt(price).toString(), periodDays: 30, maxSiteBytes: Number(bytes), dailyUpdateCap: Number(cap) };
    } catch {
      return null;
    }
  }

  /** A wallet's plan, judged by the chain's own clock like the contract does. */
  async account(user: `0x${string}`): Promise<AccountPlan> {
    const limits = await this.getLimits();
    if (!limits.pro) return { pro: false, proUntil: 0, maxSiteBytes: limits.maxSiteBytes, dailyUpdateCap: limits.dailyUpdateCap };
    const [until, block] = await Promise.all([this.read<bigint>("proUntil", [user]), this.client.getBlock()]);
    const pro = BigInt(until) > block.timestamp;
    return {
      pro,
      proUntil: Number(until),
      maxSiteBytes: pro ? limits.pro.maxSiteBytes : limits.maxSiteBytes,
      dailyUpdateCap: pro ? limits.pro.dailyUpdateCap : limits.dailyUpdateCap,
    };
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
