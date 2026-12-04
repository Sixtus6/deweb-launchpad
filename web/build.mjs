// Bundles the website into plain files in dist/: index.html, style.css, app.js.
// Everything the page needs is inside those files (no outside scripts or fonts), as DeWEB requires.
//   node build.mjs           -> build once
//   node build.mjs --serve   -> build, rebuild on change, serve on http://localhost:5173
import { build, context } from "esbuild";
import { copyFileSync, mkdirSync } from "fs";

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
};

const options = {
  entryPoints: ["src/app.ts"],
  bundle: true,
  minify: !serve,
  sourcemap: serve,
  format: "esm",
  target: "es2022",
  outfile: "dist/app.js",
  define: { __RELAYER_URL__: JSON.stringify(relayerUrl) },
  plugins: [{ name: "static", setup: (b) => b.onEnd(copyStatic) }],
  logLevel: "info",
};

if (serve) {
  const ctx = await context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: "dist", port: 5173 });
  console.log(`Launchpad website: http://localhost:${port}/  (relayer: ${relayerUrl})`);
} else {
  await build(options);
}
