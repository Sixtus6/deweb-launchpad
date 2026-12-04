import { sha256 as viemSha256 } from "viem";
import { contentTypeOf } from "./contentTypes";
import { isExternal, isNonFile, Reference, referencesInCss, referencesInHtml } from "./purity";

export interface SiteFile {
  path: string; // inside the user's folder, e.g. "index.html" or "css/style.css"
  bytes: Uint8Array;
}

export interface CheckedFile {
  path: string;
  contentType: string;
  size: number;
  sha256: `0x${string}`;
}

export interface SiteProblem {
  path: string;
  problem: string;
}

export interface SiteCheck {
  ok: boolean;
  files: CheckedFile[];
  totalBytes: number;
  errors: SiteProblem[]; // block the launch
  warnings: SiteProblem[]; // shown to the user, do not block
}

export const MAX_FILES = 100; // each file costs at least one transaction

/** Same rule as Launchpad._checkPath: 1-200 chars of A-Z a-z 0-9 . _ - /, no empty segment, no segment starting with ".". */
export const isValidPath = (path: string): boolean =>
  path.length >= 1 && path.length <= 200 && /^[A-Za-z0-9._\-/]+$/.test(path) &&
  path.split("/").every((seg) => seg.length > 0 && !seg.startsWith("."));

// viem's sha256 runs the same in Node and in browsers, so the website and the relayer share this file.
const sha256 = (bytes: Uint8Array): `0x${string}` => viemSha256(bytes);
const decoder = new TextDecoder("utf-8", { fatal: false });

/** Resolves a relative reference from a file's directory; null if it climbs above the folder. */
const resolveInside = (fromPath: string, ref: string): string | null => {
  const clean = ref.split(/[?#]/)[0];
  const parts = fromPath.split("/").slice(0, -1);
  for (const seg of clean.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(seg);
  }
  const out = parts.join("/");
  return clean.endsWith("/") || out === "" ? (out ? `${out}/index.html` : "index.html") : out;
};

/**
 * Checks a site before anyone signs or pays: DeWEB's "100% on-chain" rule, the folder rules,
 * and the Launchpad contract's limits. Pure: no network.
 */
export const checkSite = (input: SiteFile[], maxSiteBytes: number): SiteCheck => {
  const errors: SiteProblem[] = [];
  const warnings: SiteProblem[] = [];
  const files: CheckedFile[] = [];
  const seen = new Set<string>();

  if (input.length === 0) errors.push({ path: "*", problem: "no files" });
  if (input.length > MAX_FILES) errors.push({ path: "*", problem: `${input.length} files, the limit is ${MAX_FILES}` });

  for (const f of input) {
    if (!isValidPath(f.path)) {
      errors.push({ path: f.path, problem: "file names may only use A-Z a-z 0-9 . _ - and /, and no part may start with a dot" });
      continue;
    }
    if (seen.has(f.path)) {
      errors.push({ path: f.path, problem: "the same file appears twice" });
      continue;
    }
    seen.add(f.path);
    if (f.bytes.length === 0) errors.push({ path: f.path, problem: "empty file" });
    files.push({ path: f.path, contentType: contentTypeOf(f.path), size: f.bytes.length, sha256: sha256(f.bytes) });
  }

  if (!seen.has("index.html")) errors.push({ path: "index.html", problem: "an index.html is needed at the top of the folder" });

  const totalBytes = files.reduce((n, f) => n + f.size, 0);
  if (totalBytes > maxSiteBytes) errors.push({ path: "*", problem: `${totalBytes} bytes in total, the limit is ${maxSiteBytes}` });

  for (const f of input) {
    if (!seen.has(f.path)) continue;
    const type = contentTypeOf(f.path);
    let refs: Reference[] = [];
    if (/html/.test(type)) refs = referencesInHtml(decoder.decode(f.bytes));
    else if (/css/.test(type)) refs = referencesInCss(decoder.decode(f.bytes));

    for (const { url, kind } of refs) {
      if (isNonFile(url)) continue;
      if (isExternal(url)) {
        errors.push({ path: f.path, problem: `links to an outside server: ${url} (DeWEB sites must be 100% on-chain)` });
        continue;
      }
      if (url.startsWith("/")) {
        errors.push({ path: f.path, problem: `"${url}" starts with "/", so it points outside your folder; use a relative link` });
        continue;
      }
      const target = resolveInside(f.path, url);
      if (target === null) {
        if (kind === "load") errors.push({ path: f.path, problem: `"${url}" loads a file from outside your folder` });
        continue; // a plain link out of the folder (e.g. back to the front page) is allowed
      }
      if (!seen.has(target)) warnings.push({ path: f.path, problem: `"${url}" points to ${target}, which is not in your upload` });
    }
  }

  return { ok: errors.length === 0, files, totalBytes, errors, warnings };
};
