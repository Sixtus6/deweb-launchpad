import { Request, Response } from "express";
import Echo from "../../helpers/@response";
import ServiceConfig from "../../constants/config";
import { getLaunchpadReader } from "../../lib/external/launchpad";

/** GET /owner/:address: the site a wallet owns (so the website can offer "update my site") and its plan. */
export default class Owner {
  constructor(private req: Request, private res: Response) {}

  async execute() {
    try {
      const address = this.req.params.address as `0x${string}`;
      const reader = getLaunchpadReader();
      const [folder, plan] = await Promise.all([reader.siteOf(address), reader.account(address)]);
      return Echo.Passed(this.res, { address, folder, url: folder ? `${ServiceConfig.chain.siteBaseUrl}/${folder}/` : null, plan });
    } catch (error) {
      return Echo.Failed(this.res, error as Error);
    }
  }
}
