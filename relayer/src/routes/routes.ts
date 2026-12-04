import { Request, Response, Router } from "express";
import routeMD from "./middleware";
import filterCorsMD from "./middleware/header/filterCorsMD";
import { routePath } from "./path";
import Status from "./service/status";
import LimitsService from "./service/limits";
import Site from "./service/site";
import Launch from "./service/launch";
import Owner from "./service/owner";
import { ContactInbox, ContactKey, ContactSend } from "./service/contact";

export default () => {
  const route = Router();

  route
    .options(routePath.status, filterCorsMD)
    .get(routePath.status, routeMD.statusMD, (req: Request, res: Response) => new Status(req, res).execute());

  route
    .options(routePath.limits, filterCorsMD)
    .get(routePath.limits, routeMD.limitsMD, (req: Request, res: Response) => new LimitsService(req, res).execute());

  route
    .options(routePath.site, filterCorsMD)
    .get(routePath.site, routeMD.siteMD, (req: Request, res: Response) => new Site(req, res).execute());

  route
    .options(routePath.launch, filterCorsMD)
    .post(routePath.launch, routeMD.launchMD, (req: Request, res: Response) => new Launch(req, res).execute());

  route
    .options(routePath.owner, filterCorsMD)
    .get(routePath.owner, routeMD.ownerMD, (req: Request, res: Response) => new Owner(req, res).execute());

  route
    .options(routePath.contactKey, filterCorsMD)
    .get(routePath.contactKey, routeMD.contactKeyMD, (req: Request, res: Response) => new ContactKey(req, res).execute());

  route
    .options(routePath.contact, filterCorsMD)
    .post(routePath.contact, routeMD.contactMD, (req: Request, res: Response) => new ContactSend(req, res).execute());

  route
    .options(routePath.contactInbox, filterCorsMD)
    .get(routePath.contactInbox, routeMD.contactInboxMD, (req: Request, res: Response) => new ContactInbox(req, res).execute());

  return route;
};
