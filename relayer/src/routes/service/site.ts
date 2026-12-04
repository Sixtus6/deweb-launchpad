import { Request, Response } from "express";
import Echo from "../../helpers/@response";
import ServiceConfig from "../../constants/config";
import { getLaunchpadReader } from "../../lib/external/launchpad";

/** GET /site/:folder: who owns a folder, and its link if it is taken. */
export default class Site {
  constructor(private req: Request, private res: Response) {}

  async execute() {
    try {
      const folder = this.req.params.folder;
      const owner = await getLaunchpadReader().folderOwner(folder);
      return Echo.Passed(this.res, {
        folder,
        taken: owner !== null,
        owner,
        url: owner ? `${ServiceConfig.chain.siteBaseUrl}/${folder}/` : null,
      });
    } catch (error) {
      return Echo.Failed(this.res, error as Error);
    }
  }
}
