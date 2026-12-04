// "100% on-chain" check: finds references in HTML and CSS that point off-chain.
// Ported to TypeScript from TapeKit kernel/src/purity.js (SPEC §8).
/*! Includes code from TapeKit, https://github.com/TapeOutProtocol/TapeKit
 *
 * MIT License
 *
 * Copyright (c) 2026 TapeOutProtocol
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
// Added for DeWEB Launchpad: the attribute name is captured, so we can also catch links that
// start with "/" or load files from outside the user's folder (see checkSite.ts).

const ATTR = /\b(src|href|action|poster|data|formaction|background)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
const SRCSET = /\bsrcset\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)/gi;
const CSS_IMPORT = /@import\s+(?:"([^"]*)"|'([^']*)')/gi;
const META_REFRESH = /<meta[^>]+http-equiv\s*=\s*["']?refresh[^>]*content\s*=\s*["'][^"']*url=([^"'>\s]+)/gi;

export type RefKind = "link" | "load";
export interface Reference {
  url: string;
  kind: RefKind; // "link": navigation (href, action); "load": the page loads it (src, css, ...)
}

/** Off-chain: an absolute URL with a scheme (http, https, ws, wss, ftp) or protocol-relative //host. */
export const isExternal = (url: string): boolean => {
  const u = String(url || "").trim();
  return /^(?:https?|wss?|ftp):/i.test(u) || u.startsWith("//");
};

/** Not a file reference at all: data:, blob:, #anchor, mailto:, tel:, javascript:, about:. */
export const isNonFile = (url: string): boolean => /^(data:|blob:|#|mailto:|tel:|javascript:|about:)/i.test(url.trim());

const each = (re: RegExp, text: string, fn: (m: RegExpExecArray) => void) => {
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) fn(m);
};

export const referencesInHtml = (text: string): Reference[] => {
  const out: Reference[] = [];
  each(ATTR, text, (m) => {
    const url = (m[2] ?? m[3] ?? m[4] ?? "").trim();
    const attr = m[1].toLowerCase();
    if (url) out.push({ url, kind: attr === "href" || attr === "action" || attr === "formaction" ? "link" : "load" });
  });
  each(SRCSET, text, (m) => {
    for (const part of (m[1] ?? m[2] ?? "").split(",")) {
      const url = part.trim().split(/\s+/)[0];
      if (url) out.push({ url, kind: "load" });
    }
  });
  out.push(...referencesInCss(text));
  each(META_REFRESH, text, (m) => out.push({ url: m[1].trim(), kind: "link" }));
  return out;
};

export const referencesInCss = (text: string): Reference[] => {
  const out: Reference[] = [];
  each(CSS_URL, text, (m) => {
    const url = (m[1] ?? m[2] ?? m[3] ?? "").trim();
    if (url) out.push({ url, kind: "load" });
  });
  each(CSS_IMPORT, text, (m) => {
    const url = (m[1] ?? m[2] ?? "").trim();
    if (url) out.push({ url, kind: "load" });
  });
  return out;
};
