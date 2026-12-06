// Preview: shows the chosen folder as a website before anything is signed or sent.
// It runs in a sandboxed frame without allow-same-origin, so the previewed code gets an opaque origin:
// it cannot read this page, its storage or the connected wallet. On the live gateway the frame also
// inherits the page's Content-Security-Policy, so it cannot load scripts from outside servers.
// The frame gets the files by postMessage and serves them to itself as blob: URLs (allowed by that policy).
import type { SiteFile } from "../../relayer/src/lib/site/checkSite";
import { contentTypeOf } from "../../relayer/src/lib/site/contentTypes";

/**
 * Runs INSIDE the frame. It must be self-contained (it is turned into a string), and it must not trust
 * anything but its parent: it only takes the files from window.parent.
 */
function frameMain() {
  type F = { path: string; type: string; bytes: ArrayBuffer };
  const files = new Map<string, F>();
  const urls = new Map<string, string>(); // path -> blob: URL
  const notes = new Set<string>();
  const say = (msg: any) => parent.postMessage(msg, "*");

  const norm = (base: string, ref: string): string | null => {
    let r = ref.trim();
    if (!r || /^(data:|blob:|#|mailto:|tel:|javascript:|about:)/i.test(r)) return null;
    if (/^[a-z][a-z0-9+.-]*:/i.test(r) || r.startsWith("//")) return null; // outside the folder
    r = r.split("#")[0].split("?")[0];
    if (!r) return null;
    try { r = decodeURIComponent(r); } catch { /* keep as is */ }
    const parts = r.startsWith("/") ? [] : base.split("/").slice(0, -1);
    for (const seg of r.split("/")) {
      if (seg === "" || seg === ".") continue;
      if (seg === "..") parts.pop();
      else parts.push(seg);
    }
    let p = parts.join("/");
    if (r.endsWith("/")) p = p ? `${p}/index.html` : "index.html";
    if (!files.has(p) && files.has(`${p}/index.html`)) p = `${p}/index.html`;
    return files.has(p) ? p : null;
  };
  const text = (f: F) => new TextDecoder().decode(f.bytes);
  const blob = (data: BlobPart, type: string) => URL.createObjectURL(new Blob([data], { type }));
  const isHtml = (p: string) => /\.html?$/i.test(p);
  const isJs = (p: string) => /\.m?js$/i.test(p);
  const isCss = (p: string) => /\.css$/i.test(p);
  const external = (ref: string) => /^(https?:)?\/\//i.test(ref.trim());

  // CSS: url(...) and @import point at blob: URLs of the files they name
  const cssDoing = new Set<string>();
  const fixCss = (css: string, base: string): string =>
    css
      .replace(/@import\s+(["'])([^"']+)\1/gi, (m, q, ref) => {
        const p = norm(base, ref);
        return p ? `@import ${q}${urlOf(p)}${q}` : m;
      })
      .replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (m, q, ref) => {
        const p = norm(base, ref);
        if (!p && external(ref)) notes.add("Some styles or fonts come from outside your folder: they will not load.");
        return p ? `url(${q}${urlOf(p)}${q})` : m;
      });

  // JS: an import of another file becomes "dw-site:<path>", which the page's import map points at that
  // file's blob: URL. So files can import each other in any order, loops included (bundlers make those).
  const fixJs = (js: string, base: string): string =>
    js
      .replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)(["'`])(\.{1,2}\/[^"'`\n]+)\2/g, (m, pre, q, ref) => {
        const p = norm(base, ref);
        return p && isJs(p) ? `${pre}${q}dw-site:${p}${q}` : m;
      })
      .replace(/new URL\(\s*(["'`])([^"'`\n]+)\1\s*,\s*import\.meta\.url\s*\)/g, (m, q, ref) => {
        const p = norm(base, ref);
        return p ? `new URL(${q}${urlOf(p)}${q})` : m;
      })
      .replace(/(["'`])(\.{0,2}\/?[\w\-./]+\.(?:png|jpe?g|gif|svg|webp|avif|ico|mp3|mp4|webm|ogg|wav|woff2?|ttf|otf|json))\1/gi, (m, q, ref) => {
        const p = norm(base, ref) ?? norm(page, ref);
        return p ? `${q}${urlOf(p)}${q}` : m;
      });

  let mapped = false; // the import map is written into the first page only: the browser keeps it
  let page = "index.html"; // the page being shown: JS asset paths are often relative to it
  const urlOf = (p: string): string => {
    const known = urls.get(p);
    if (known) return known;
    const f = files.get(p)!;
    let u: string;
    if (isCss(p)) {
      if (cssDoing.has(p)) return "";
      cssDoing.add(p);
      u = blob(fixCss(text(f), p), "text/css");
      cssDoing.delete(p);
    } else if (isJs(p)) {
      u = blob(fixJs(text(f), p), "text/javascript");
    } else {
      u = blob(f.bytes, f.type);
    }
    urls.set(p, u);
    return u;
  };

  // the script every shown page starts with: page links stay in the preview, outside links are reported
  const guard = `<script>document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest("a[href]"):null;if(!a)return;var n=a.getAttribute("data-dw-page");if(n!==null){e.preventDefault();window.__dwShow(n);return}var h=(a.getAttribute("href")||"").trim();if(h.charAt(0)==="#"){e.preventDefault();if(location.hash!==h)location.hash=h;else if(h.length>1){var t=document.getElementById(decodeURIComponent(h.slice(1)));if(t)t.scrollIntoView()}return}if(/^(https?:)?\\/\\//i.test(h)||/^(mailto|tel):/i.test(h)){e.preventDefault();parent.postMessage({dw:"external",href:h},"*")}},true);<\/script>`;

  const show = (path: string) => {
    const f = files.get(path);
    if (!f) return say({ dw: "missing", path });
    page = path;
    const doc = new DOMParser().parseFromString(text(f), "text/html");
    const fix = (el: Element, attr: string, kind: "load" | "link") => {
      const ref = el.getAttribute(attr);
      if (ref === null) return;
      const p = norm(path, ref);
      if (p && kind === "link" && isHtml(p)) { el.setAttribute("data-dw-page", p); return; }
      if (p) el.setAttribute(attr, urlOf(p));
      else if (kind === "load" && external(ref)) notes.add("Some files are loaded from outside your folder: they will not show in the preview, and the checks refuse them.");
    };
    doc.querySelectorAll("script[src],img[src],source[src],video[src],audio[src],track[src],embed[src],input[src],iframe[src]").forEach((el) => fix(el, "src", "load"));
    doc.querySelectorAll("video[poster]").forEach((el) => fix(el, "poster", "load"));
    doc.querySelectorAll("link[href]").forEach((el) => fix(el, "href", "load"));
    doc.querySelectorAll("a[href],area[href]").forEach((el) => fix(el, "href", "link"));
    doc.querySelectorAll("img[srcset],source[srcset]").forEach((el) => {
      el.setAttribute("srcset", (el.getAttribute("srcset") || "").split(",").map((part) => {
        const [ref, ...rest] = part.trim().split(/\s+/);
        const p = norm(path, ref || "");
        return [p ? urlOf(p) : ref, ...rest].join(" ");
      }).join(", "));
    });
    doc.querySelectorAll("style").forEach((el) => { el.textContent = fixCss(el.textContent || "", path); });
    doc.querySelectorAll("[style]").forEach((el) => el.setAttribute("style", fixCss(el.getAttribute("style") || "", path)));
    doc.querySelectorAll("script:not([src])").forEach((el) => {
      if (/^(module|text\/javascript|application\/javascript)?$/i.test(el.getAttribute("type") || "")) el.textContent = fixJs(el.textContent || "", path);
    });
    doc.querySelectorAll("base").forEach((el) => el.remove());
    let importMap = "";
    if (!mapped) {
      const imports: Record<string, string> = {};
      for (const p of files.keys()) if (isJs(p)) imports[`dw-site:${p}`] = urlOf(p);
      importMap = `<script type="importmap">${JSON.stringify({ imports }).replace(/</g, "\\u003c")}<\/script>`;
      mapped = true;
    }
    const html = `<!doctype html>${doc.documentElement.outerHTML}`.replace(/<head([^>]*)>/i, (_m, attrs) => `<head${attrs}>${guard}${importMap}`);
    document.open();
    document.write(html);
    document.close();
    say({ dw: "shown", path, notes: Array.from(notes) });
  };
  (window as any).__dwShow = show;

  const RealURL = URL;
  class PreviewURL extends RealURL {
    constructor(url: string | URL, base?: string | URL) {
      let b = base;
      if (b !== undefined) {
        try { new RealURL(url, b); } catch { b = "https://preview.invalid/"; }
      }
      super(url, b);
    }
  }
  (window as any).URL = PreviewURL;

  addEventListener("message", (e) => {
    if (e.source !== parent || !e.data || e.data.dw !== "files") return;
    for (const f of e.data.files as F[]) files.set(f.path, f);
    show(files.has("index.html") ? "index.html" : "");
  });
  say({ dw: "ready" });
}

const FRAME_HTML = `<!doctype html><html><head><meta charset="utf-8"><script>(${frameMain.toString()})()<\/script></head><body></body></html>`;

export interface PreviewHandlers {
  onShown: (path: string, notes: string[]) => void;
  onExternal: (href: string) => void;
}

/** Puts the site into `frame` (a fresh <iframe>); returns a function that stops listening. */
export const startPreview = (frame: HTMLIFrameElement, files: SiteFile[], on: PreviewHandlers): (() => void) => {
  frame.setAttribute("sandbox", "allow-scripts"); // no allow-same-origin: the site cannot touch this page or the wallet
  frame.setAttribute("referrerpolicy", "no-referrer");
  const payload = files.map((f) => ({ path: f.path, type: contentTypeOf(f.path), bytes: f.bytes.slice().buffer }));
  const listener = (e: MessageEvent) => {
    if (e.source !== frame.contentWindow || !e.data || typeof e.data.dw !== "string") return; // only our frame, only our messages
    if (e.data.dw === "ready") frame.contentWindow!.postMessage({ dw: "files", files: payload }, "*");
    else if (e.data.dw === "shown") on.onShown(String(e.data.path), Array.isArray(e.data.notes) ? e.data.notes.map(String) : []);
    else if (e.data.dw === "external") on.onExternal(String(e.data.href).slice(0, 300));
  };
  addEventListener("message", listener);
  frame.srcdoc = FRAME_HTML;
  return () => removeEventListener("message", listener);
};
