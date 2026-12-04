import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { checkSite, isValidPath, SiteFile } from "../../src/lib/site/checkSite";

const enc = (s: string) => new TextEncoder().encode(s);
const file = (path: string, text: string): SiteFile => ({ path, bytes: enc(text) });
const LIMIT = 500_000;
const problems = (files: SiteFile[]) => checkSite(files, LIMIT).errors.map((e) => e.problem).join(" | ");

describe("checkSite", () => {
  it("accepts the test page we published on mainnet, with the same fingerprint", () => {
    const bytes = readFileSync(join(__dirname, "../fixtures/test-site-index.html"));
    const res = checkSite([{ path: "index.html", bytes }], LIMIT);
    expect(res.ok).toBe(true);
    expect(res.files[0]).toEqual({
      path: "index.html",
      contentType: "text/html; charset=utf-8",
      size: 698,
      sha256: "0x3914a4af13c6dc1bc421477e2fd35a5d5f5a066ae4db8b753b7dbaff41472bd3",
    });
  });

  it("accepts a normal multi-page site with relative links", () => {
    const res = checkSite([
      file("index.html", '<link href="css/site.css" rel="stylesheet"><a href="about.html">About</a><img src="img/logo.png">'),
      file("about.html", '<a href="./">Home</a> <a href="index.html#top">Top</a> <a href="mailto:a@b.c">Mail</a>'),
      file("css/site.css", "body{background:url(../img/bg.png)}"),
      file("img/logo.png", "png"),
      file("img/bg.png", "png"),
    ], LIMIT);
    expect(res.errors).toEqual([]);
    expect(res.warnings).toEqual([]);
    expect(res.totalBytes).toBeGreaterThan(0);
  });

  it("needs an index.html at the top", () => {
    expect(problems([file("home.html", "hi")])).toMatch(/index\.html is needed/);
    expect(problems([file("site/index.html", "hi")])).toMatch(/index\.html is needed/);
  });

  it("refuses links to outside servers, wherever they hide", () => {
    for (const html of [
      '<script src="https://cdn.example/app.js"></script>',
      '<link href="//fonts.example/f.css" rel="stylesheet">',
      "<style>@import 'https://x.example/a.css';</style>",
      '<div style="background:url(https://x.example/bg.png)"></div>',
      '<img srcset="a.png 1x, https://x.example/b.png 2x">',
      '<meta http-equiv="refresh" content="0; url=https://x.example">',
      "<a href=http://x.example>unquoted</a>",
    ]) {
      expect(problems([file("index.html", html)]), html).toMatch(/outside server/);
    }
    expect(problems([file("index.html", "ok"), file("s.css", "@import url(https://x.example/a.css);")])).toMatch(/outside server/);
  });

  it("refuses links that start with / (they leave your folder)", () => {
    expect(problems([file("index.html", '<link href="/style.css" rel="stylesheet">')])).toMatch(/starts with "\/"/);
  });

  it("refuses loading files from outside your folder, but allows a plain link out", () => {
    expect(problems([file("index.html", '<script src="../ada/app.js"></script>')])).toMatch(/loads a file from outside/);
    expect(checkSite([file("index.html", '<a href="../">Back to the front page</a>')], LIMIT).ok).toBe(true);
  });

  it("warns, without blocking, about links to files that are not uploaded", () => {
    const res = checkSite([file("index.html", '<a href="missing.html">x</a>')], LIMIT);
    expect(res.ok).toBe(true);
    expect(res.warnings[0].problem).toMatch(/missing\.html/);
  });

  it("enforces the size limit and file-name rules the contract enforces", () => {
    expect(checkSite([{ path: "index.html", bytes: new Uint8Array(LIMIT + 1) }], LIMIT).ok).toBe(false);
    for (const bad of ["../x.html", "/x.html", "a//b.html", ".env", "dir/.hidden", "a b.html", "é.html"]) {
      expect(isValidPath(bad), bad).toBe(false);
    }
    for (const good of ["index.html", "css/site.css", "img/logo-2_x.png"]) expect(isValidPath(good), good).toBe(true);
  });

  it("refuses empty files and duplicates", () => {
    expect(problems([file("index.html", "")])).toMatch(/empty/);
    expect(problems([file("index.html", "a"), file("index.html", "b")])).toMatch(/twice/);
  });
});
