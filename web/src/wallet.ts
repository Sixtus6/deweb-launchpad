// Connects to the wallet the browser already has (OKX Wallet, MetaMask...), through the standard
// EIP-1193 interface. Nothing is loaded from outside: the wallet extension injects it into the page.

type Hex = `0x${string}`;

export interface Eip1193 {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on?(event: string, handler: (...args: any[]) => void): void;
}

declare global {
  interface Window {
    ethereum?: Eip1193;
    okxwallet?: Eip1193;
  }
}

export const X_LAYER = {
  chainId: "0xc4", // 196
  chainName: "X Layer Mainnet",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: ["https://rpc.xlayer.tech"],
  blockExplorerUrls: ["https://www.oklink.com/x-layer"],
};

/** OKX Wallet first (this is an X Layer project), then any standard wallet. */
export const findWallet = (): Eip1193 | null => window.okxwallet ?? window.ethereum ?? null;

/** Asks the user to connect; returns their address. */
export const connect = async (wallet: Eip1193): Promise<Hex> => {
  const accounts = (await wallet.request({ method: "eth_requestAccounts" })) as string[];
  if (!accounts?.[0]) throw new Error("the wallet returned no account");
  return accounts[0] as Hex;
};

/**
 * Signing is chain-specific (the message includes chain 196), so the wallet must be on X Layer.
 * Switching networks costs nothing.
 */
export const ensureXLayer = async (wallet: Eip1193): Promise<void> => {
  const current = (await wallet.request({ method: "eth_chainId" })) as string;
  if (current?.toLowerCase() === X_LAYER.chainId) return;
  try {
    await wallet.request({ method: "wallet_switchEthereumChain", params: [{ chainId: X_LAYER.chainId }] });
  } catch (error: any) {
    if (error?.code !== 4902) throw error; // 4902: the wallet does not know X Layer yet
    await wallet.request({ method: "wallet_addEthereumChain", params: [X_LAYER] });
  }
};

/**
 * Asks the wallet to forget this site, where the wallet supports it (EIP-2255 wallet_revokePermissions).
 * Wallets that do not support it simply keep the site in their "connected sites" list; the page forgets
 * the account either way, and the user can remove the site in the wallet settings.
 */
export const disconnect = async (wallet: Eip1193): Promise<void> => {
  try {
    await wallet.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] });
  } catch {
    // not supported by this wallet: nothing more to do
  }
};

export const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
