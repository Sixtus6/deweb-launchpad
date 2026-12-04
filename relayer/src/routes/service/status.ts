import { Request, Response } from "express";
import { formatEther } from "viem";
import Echo from "../../helpers/@response";
import ServiceConfig from "../../constants/config";
import { getChainWriter } from "../../lib/external/launchpadWriter";

/** Roughly what one small launch costs in gas, in wei (measured on mainnet: about 0.00002 OKB). */
const SMALL_LAUNCH_WEI = 20_000_000_000_000n;

/** GET /status: is the relayer up, which contract does it serve, and can it pay for launches. */
export default class Status {
  req: Request;
  res: Response;

  constructor(req: Request, res: Response) {
    this.req = req;
    this.res = res;
  }

  /** The relayer wallet's public address and balance. Never the key. */
  private async relayerWallet() {
    const writer = getChainWriter();
    if (!writer) return { sending: false, address: null, balanceOkb: null, smallLaunchesLeft: null };
    try {
      const wei = await writer.balance();
      return { sending: true, address: writer.sender, balanceOkb: Number(formatEther(wei)), smallLaunchesLeft: Number(wei / SMALL_LAUNCH_WEI) };
    } catch {
      return { sending: true, address: writer.sender, balanceOkb: null, smallLaunchesLeft: null }; // chain unreachable
    }
  }

  async execute() {
    try {
      return Echo.Passed(this.res, {
        message: "service is up and running",
        status: "ok",
        environment: ServiceConfig.service.environment,
        chainId: ServiceConfig.chain.chainId,
        launchpad: ServiceConfig.chain.launchpadAddress,
        circuitId: ServiceConfig.chain.circuitId,
        relayer: await this.relayerWallet(),
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
      });
    } catch (error) {
      return Echo.Failed(this.res, error as Error);
    }
  }
}
