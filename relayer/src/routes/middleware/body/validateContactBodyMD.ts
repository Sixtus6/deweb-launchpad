import { NextFunction, Request, Response } from "express";
import Echo from "../../../helpers/@response";
import { CONTACT } from "../../../lib/contact/hub";

const HEX = /^0x(?:[0-9a-fA-F]{2})+$/;

/** POST /contact body: { payload: "0x..." }, a sealed TapeSend message made in the visitor's browser. */
export const contactBodyProblems = (body: any): string[] => {
  const payload = body?.payload;
  if (typeof payload !== "string" || !HEX.test(payload)) return ["payload must be hex bytes starting with 0x"];
  if ((payload.length - 2) / 2 > CONTACT.maxPayload) return [`payload is larger than ${CONTACT.maxPayload} bytes`];
  return [];
};

export default (req: Request, res: Response, next: NextFunction) => {
  const problems = contactBodyProblems(req.body);
  return problems.length === 0 ? next() : Echo.Error(res, problems);
};
