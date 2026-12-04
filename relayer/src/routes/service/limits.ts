import { Request, Response } from "express";
import Echo from "../../helpers/@response";
import { getLaunchpadReader } from "../../lib/external/launchpad";

/** GET /limits: the contract's fixed limits, and how many free launches are left today. */
export default class LimitsService {
  constructor(private req: Request, private res: Response) {}

  async execute() {
    try {
      const reader = getLaunchpadReader();
      const [limits, day] = await Promise.all([reader.getLimits(), reader.currentDay()]);
      const launchesToday = await reader.launchesOn(day);
      return Echo.Passed(this.res, {
        ...limits,
        launchesToday,
        launchesLeftToday: Math.max(0, limits.dailyLaunchCap - launchesToday),
        resetsAt: new Date(Number((day + 1n) * 86_400n) * 1000).toISOString(),
      });
    } catch (error) {
      return Echo.Failed(this.res, error as Error);
    }
  }
}
