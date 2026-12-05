import { encodeFunctionData, hashTypedData, parseAbi, recoverTypedDataAddress } from "viem";

type Hex = `0x${string}`;

/**
 * The launch request a user signs, as EIP-712 typed data. Must match Launchpad.sol:
 * EIP712("DeWEB Launchpad", version) ("1" on v1, "2" on v2; the relayer's /limits says which) and
 * Request(uint8 action,address user,string folder,bytes32 manifestRoot,uint32 totalBytes,uint256 nonce,uint256 deadline).
 * Wallets show these fields to the user before they sign.
 */
export const requestTypes = {
  Request: [
    { name: "action", type: "uint8" },
    { name: "user", type: "address" },
    { name: "folder", type: "string" },
    { name: "manifestRoot", type: "bytes32" },
    { name: "totalBytes", type: "uint32" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

export const requestDomain = (chainId: number, launchpad: Hex, version = "1") =>
  ({ name: "DeWEB Launchpad", version, chainId, verifyingContract: launchpad }) as const;

export interface SignableRequest {
  action: number;
  user: Hex;
  folder: string;
  manifestRoot: Hex;
  totalBytes: number;
  nonce: bigint;
  deadline: bigint;
}

/** The 32-byte message the user's wallet signs; equals Launchpad.requestDigest(r). */
export const requestDigest = (r: SignableRequest, chainId: number, launchpad: Hex, version = "1"): Hex =>
  hashTypedData({ domain: requestDomain(chainId, launchpad, version), types: requestTypes, primaryType: "Request", message: r });

/** Who signed a request: the website and the helper script use this to catch a wrong account before sending. */
export const recoverRequestSigner = (r: SignableRequest, chainId: number, launchpad: Hex, signature: Hex, version = "1"): Promise<Hex> =>
  recoverTypedDataAddress({ domain: requestDomain(chainId, launchpad, version), types: requestTypes, primaryType: "Request", message: r, signature });

/** Transaction data for Launchpad v2's buyPro(user, periods): the payer sends proPrice x periods with it. */
export const encodeBuyPro = (user: Hex, periods: number): Hex =>
  encodeFunctionData({ abi: buyProAbi, functionName: "buyPro", args: [user, BigInt(periods)] });
const buyProAbi = parseAbi(["function buyPro(address user, uint256 periods) payable returns (uint64)"]);
