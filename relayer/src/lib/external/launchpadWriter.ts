import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import ServiceConfig from "../../constants/config";
import { folderKey, xLayer } from "./launchpad";
import { CONTACT, HUB_ABI, ZERO_REF } from "../contact/hub";
import { logger } from "../../helpers/@logger";

type Hex = `0x${string}`;

/** What the user signs (Launchpad.Request). */
export interface LaunchRequest {
  action: number; // 0 launch, 1 update
  user: Hex;
  folder: string;
  manifestRoot: Hex;
  totalBytes: number;
  nonce: bigint;
  deadline: bigint;
}

/** One file of the manifest (Launchpad.FileMeta). */
export interface FileMeta {
  path: string;
  contentType: string;
  sha256Hash: Hex;
  size: number;
}

/** The Launchpad and SiteRegistry functions the relayer calls (see contracts/src/Launchpad.sol). */
export const writerAbi = parseAbi([
  "function preview((uint8 action, address user, string folder, bytes32 manifestRoot, uint32 totalBytes, uint256 nonce, uint256 deadline) r, bytes signature) view returns (bool allow, uint8 reason, bytes1 inputs)",
  "function submit((uint8 action, address user, string folder, bytes32 manifestRoot, uint32 totalBytes, uint256 nonce, uint256 deadline) r, bytes signature) returns (bool allow, uint8 reason)",
  "function writeFile(string folder, (string path, string contentType, bytes32 sha256Hash, uint32 size) f, bytes32[] proof, bytes data)",
  "function appendChunk(string folder, string path, uint256 expectIndex, bytes data)",
  "function finish(string folder)",
  "function container() view returns (address)",
  "function sessions(bytes32 folderKey) view returns (address owner, bytes32 root, uint32 totalBytes, uint32 written, uint64 expires, uint64 id)",
]);

export const registryAbi = parseAbi(["function read(address container, string path) view returns (bytes)"]);

/** Everything the launch flow needs from the chain. The real one sends transactions; tests use a stand-in. */
export interface ChainWriter {
  readonly sender: Hex;
  preview(r: LaunchRequest, signature: Hex): Promise<{ allow: boolean; reason: number }>;
  /** Each of these sends one transaction, waits for it, and returns its hash. Throws if it reverted. */
  submit(r: LaunchRequest, signature: Hex): Promise<Hex>;
  writeFile(folder: string, meta: FileMeta, proof: Hex[], data: Hex): Promise<Hex>;
  appendChunk(folder: string, path: string, index: number, data: Hex): Promise<Hex>;
  finish(folder: string): Promise<Hex>;
  /** The open upload session for a folder: its owner and signed root (zero owner = none). */
  session(folder: string): Promise<{ owner: Hex; root: Hex }>;
  /** Reads a stored file back from SiteRegistry, e.g. "tolu/index.html". */
  readFile(fullPath: string): Promise<Hex>;
  /** The relayer wallet's OKB balance, in wei. */
  balance(): Promise<bigint>;
  /**
   * Sends a sealed TapeSend message from the mailroom container (circuit #12, held by this wallet)
   * to an endpoint through the DeWEB Hub. Returns the transaction and the message's inbox position.
   */
  sendMessage(to: Hex, payload: Hex): Promise<{ hash: Hex; inboxIndex: number }>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs `attempt` until it succeeds, waiting a little longer each time (1, 2, 3, 4, 5 s): for errors caused
 * by an RPC node that has not caught up yet. After the last try the last error is thrown.
 */
export const retryWhileLagging = async <T>(attempt: () => Promise<T>, waitsMs: number[] = [1000, 2000, 3000, 4000, 5000]): Promise<T> => {
  for (let i = 0; ; i++) {
    try {
      return await attempt();
    } catch (error) {
      if (i >= waitsMs.length) throw error;
      logger.warn("chain call failed, trying again", { attempt: i + 1, error: String((error as Error)?.message ?? error).split("\n")[0] });
      await sleep(waitsMs[i]);
    }
  }
};

const asTuple = (r: LaunchRequest) =>
  ({ action: r.action, user: r.user, folder: r.folder, manifestRoot: r.manifestRoot, totalBytes: r.totalBytes, nonce: r.nonce, deadline: r.deadline }) as const;

/** Sends from the relayer wallet. Created only when RELAYER_PRIVATE_KEY is set; the key is never logged. */
export class ViemChainWriter implements ChainWriter {
  readonly sender: Hex;
  private readonly pub;
  private readonly wallet;
  private readonly launchpad = ServiceConfig.chain.launchpadAddress as Hex;
  private containerAddress?: Hex;

  constructor(privateKey: Hex) {
    const account = privateKeyToAccount(privateKey);
    this.sender = account.address;
    const transport = http(ServiceConfig.chain.rpcUrl);
    this.pub = createPublicClient({ chain: xLayer, transport });
    this.wallet = createWalletClient({ chain: xLayer, transport, account });
  }

  private async send(functionName: "submit" | "writeFile" | "appendChunk" | "finish", args: readonly unknown[]): Promise<Hex> {
    // The public RPC is served by several nodes, and one can lag a block behind the one that confirmed our
    // last transaction. A simulation there sees old state (an appendChunk then fails with BadIndex, a finish
    // with Incomplete). So the simulation and sending are retried for a short while; nothing is sent until a
    // simulation passes, and a call that really reverts still fails, only a few seconds later.
    const hash = await retryWhileLagging(async () => {
      // simulate first: a call that would revert costs nothing and never leaves the relayer
      const { request } = await this.pub.simulateContract({
        address: this.launchpad,
        abi: writerAbi,
        functionName,
        args: args as never,
        account: this.wallet.account,
      });
      return this.wallet.writeContract(request);
    });
    const receipt = await this.pub.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`${functionName} reverted in ${hash}`);
    await this.waitForBlock(receipt.blockNumber);
    return hash;
  }

  /** Waits (up to about 10 s) until the RPC we read from has the block our transaction landed in. */
  private async waitForBlock(block: bigint) {
    for (let i = 0; i < 20; i++) {
      if ((await this.pub.getBlockNumber({ cacheTime: 0 })) >= block) return;
      await sleep(500);
    }
  }

  async preview(r: LaunchRequest, signature: Hex) {
    const [allow, reason] = await this.pub.readContract({
      address: this.launchpad,
      abi: writerAbi,
      functionName: "preview",
      args: [asTuple(r), signature],
    });
    return { allow, reason: Number(reason) };
  }

  submit(r: LaunchRequest, signature: Hex) {
    return this.send("submit", [asTuple(r), signature]);
  }

  writeFile(folder: string, meta: FileMeta, proof: Hex[], data: Hex) {
    return this.send("writeFile", [folder, meta, proof, data]);
  }

  appendChunk(folder: string, path: string, index: number, data: Hex) {
    return this.send("appendChunk", [folder, path, BigInt(index), data]);
  }

  finish(folder: string) {
    return this.send("finish", [folder]);
  }

  async session(folder: string) {
    const [owner, root] = await this.pub.readContract({
      address: this.launchpad,
      abi: writerAbi,
      functionName: "sessions",
      args: [folderKey(folder)],
    });
    return { owner, root };
  }

  balance(): Promise<bigint> {
    return this.pub.getBalance({ address: this.sender });
  }

  async sendMessage(to: Hex, payload: Hex) {
    // simulate first (as for launches): a message the Hub would refuse costs nothing
    const { request, result } = await this.pub.simulateContract({
      address: CONTACT.hub,
      abi: HUB_ABI,
      functionName: "send",
      args: [CONTACT.processor, BigInt(CONTACT.mailroomCircuitId), to, ZERO_REF, payload],
      account: this.wallet.account,
    });
    const hash = await this.wallet.writeContract(request);
    const receipt = await this.pub.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`send reverted in ${hash}`);
    return { hash, inboxIndex: Number(result) };
  }

  async readFile(fullPath: string): Promise<Hex> {
    if (!this.containerAddress) {
      this.containerAddress = await this.pub.readContract({ address: this.launchpad, abi: writerAbi, functionName: "container" });
    }
    return this.pub.readContract({
      address: ServiceConfig.chain.siteRegistryAddress as Hex,
      abi: registryAbi,
      functionName: "read",
      args: [this.containerAddress, fullPath],
    });
  }
}

let writer: ChainWriter | null | undefined;

/** The shared writer, or null when no relayer key is configured (sending switched off). */
export const getChainWriter = (): ChainWriter | null => {
  if (writer === undefined) {
    const key = ServiceConfig.relayer.privateKey;
    writer = key ? new ViemChainWriter(key as Hex) : null;
  }
  return writer;
};

/** Tests use this to swap in a stand-in chain. */
export const setChainWriter = (w: ChainWriter | null | undefined): void => {
  writer = w;
};

