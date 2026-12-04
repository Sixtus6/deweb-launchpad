import { NextFunction, Request, Response } from "express";
import Echo from "../../../helpers/@response";
import { isValidFolder } from "../params/validateFolderMD";

const HEX32 = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const SIGNATURE = /^0x[0-9a-fA-F]{130}$/;
const UINT = /^[0-9]{1,78}$/;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * POST /launch body:
 * { request: { action, user, folder, manifestRoot, totalBytes, nonce, deadline }, signature, files: [{ path, data }] }
 * nonce and deadline are decimal strings (they can be larger than a JS number); data is base64.
 */
export const launchBodyProblems = (body: any): string[] => {
  const p: string[] = [];
  const r = body?.request;
  if (!r || typeof r !== "object") return ["request is missing"];
  if (r.action !== 0 && r.action !== 1) p.push("request.action must be 0 (launch) or 1 (update)");
  if (typeof r.user !== "string" || !ADDRESS.test(r.user)) p.push("request.user must be a 0x address");
  if (typeof r.folder !== "string" || !isValidFolder(r.folder)) p.push("request.folder must be 3-32 characters: a-z, 0-9 and -");
  if (typeof r.manifestRoot !== "string" || !HEX32.test(r.manifestRoot)) p.push("request.manifestRoot must be 32 bytes of hex");
  if (!Number.isInteger(r.totalBytes) || r.totalBytes <= 0) p.push("request.totalBytes must be a positive whole number");
  if (typeof r.nonce !== "string" || !UINT.test(r.nonce)) p.push("request.nonce must be a whole number written as a string");
  if (typeof r.deadline !== "string" || !UINT.test(r.deadline)) p.push("request.deadline must be a unix time written as a string");
  if (typeof body.signature !== "string" || !SIGNATURE.test(body.signature)) p.push("signature must be 65 bytes of hex");
  if (!Array.isArray(body.files) || body.files.length === 0) p.push("files must be a non-empty list");
  else
    body.files.forEach((f: any, i: number) => {
      if (typeof f?.path !== "string" || typeof f?.data !== "string" || !BASE64.test(f.data))
        p.push(`files[${i}] needs a path and base64 data`);
    });
  return p;
};

export default (req: Request, res: Response, next: NextFunction) => {
  const problems = launchBodyProblems(req.body);
  return problems.length === 0 ? next() : Echo.Error(res, problems);
};
