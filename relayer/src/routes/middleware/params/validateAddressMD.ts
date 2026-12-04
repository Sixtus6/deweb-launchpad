import { NextFunction, Request, Response } from "express";
import Echo from "../../../helpers/@response";

export default (req: Request, res: Response, next: NextFunction) =>
  /^0x[0-9a-fA-F]{40}$/.test(req.params.address ?? "") ? next() : Echo.Error(res, "address must be a 0x address");
