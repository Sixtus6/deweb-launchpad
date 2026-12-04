import { NextFunction, Request, Response } from "express";
import Echo from "../../../helpers/@response";

import { isValidFolder } from "../../../lib/site/names";

export { isValidFolder };

export default (req: Request, res: Response, next: NextFunction) => {
  const folder = req.params.folder ?? "";
  return isValidFolder(folder)
    ? next()
    : Echo.Error(res, "folder must be 3-32 characters: a-z, 0-9 and -, not starting or ending with -");
};
