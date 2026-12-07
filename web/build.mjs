// Bundles the website into plain files in dist/: index.html, style.css, app.js (the Launchpad page)
// and home.js (the "Contact us" form of the main page, which loads it from launchpad/home.js).
// With --serve it also builds the owner's inbox page (inbox.html, inbox.js), which is never part of a production build:
// it holds a decryption key, so it must not be published into the shared container.
// Everything the page needs is inside those files (no outside scripts or fonts), as DeWEB requires.
//   node build.mjs           -> build once
//   node build.mjs --serve   -> build, rebuild on change, serve on http://localhost:5173
//   node build.mjs --inbox   -> build only the inbox page into ../relayer/public/inbox/, which the relayer serves at
//                               /inbox/ on its own address (never the shared tapekit.org address); it calls the relayer at /v2
import { build, context } from "esbuild";
import { copyFileSync, mkdirSync } from "fs";

if (process.argv.includes("--inbox")) {
  const out = "../relayer/public/inbox";
  mkdirSync(out, { recursive: true });
  await build({
    entryPoints: { inbox: "src/inbox.ts" },
    bundle: true,
    minify: true,
    format: "esm",
    target: "es2022",
    outdir: out,
    define: { __RELAYER_URL__: JSON.stringify(process.env.RELAYER_URL ?? "/v2") },
    logLevel: "info",
  });
  copyFileSync("src/inbox.html", `${out}/index.html`);
  copyFileSync("src/inbox.css", `${out}/inbox.css`);
  process.exit(0);
}

const serve = process.argv.includes("--serve");
const relayerUrl = process.env.RELAYER_URL ?? (serve ? "http://localhost:8000/v2" : "");
if (!serve && !relayerUrl) {
  console.error("Set RELAYER_URL for a production build, e.g. RELAYER_URL=https://relayer.example/v2 npm run build");
  process.exit(1);
}

mkdirSync("dist", { recursive: true });
const copyStatic = () => {
  copyFileSync("src/index.html", "dist/index.html");
  copyFileSync("src/style.css", "dist/style.css");
  copyFileSync("src/logo.svg", "dist/logo.svg");
  if (serve) {
    copyFileSync("src/inbox.html", "dist/inbox.html");
    copyFileSync("src/inbox.css", "dist/inbox.css");
  }
};

const options = {
  entryPoints: serve ? { app: "src/app.ts", home: "src/home.ts", inbox: "src/inbox.ts" } : { app: "src/app.ts", home: "src/home.ts" },
  bundle: true,
  minify: !serve,
  sourcemap: serve,
  format: "esm",
  target: "es2022",
  outdir: "dist",
  define: { __RELAYER_URL__: JSON.stringify(relayerUrl) },
  plugins: [{ name: "static", setup: (b) => b.onEnd(copyStatic) }],
  logLevel: "info",
};

if (serve) {
  const ctx = await context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: "dist", port: 5173 });
  console.log(`Launchpad website: http://localhost:${port}/  (relayer: ${relayerUrl})`);
  console.log(`Your inbox (this computer only): http://localhost:${port}/inbox.html`);
} else {
  await build(options);
}
