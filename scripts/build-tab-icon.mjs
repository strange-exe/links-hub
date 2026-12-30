// Production copy of the animated tab icon script (runs before and after `next build`, never in dev).
//
// public/tab-icon.js stays the readable source: the identical file ships on the portfolio, dev serves it as is, and
// scripts/tab-icon.test.mjs loads it. For the export it is minified with esbuild and written under a content-hashed
// name, public/assets/<hash>.js (gitignored, like public/pdfjs/), so it can be cached forever like Next's chunks.
// next.config.ts reads that name in the production build phase and passes it to app/layout.tsx as TAB_ICON_SRC, so
// Next itself renders the hashed path in every page and RSC payload (and gen-headers.mjs hashes those inline
// scripts as built). With --prune (postbuild) the readable copy Next made of public/tab-icon.js is removed from out/.
// Minify docs: https://esbuild.github.io/api/#minify (transform API, no bundling, so the script's IIFE is kept as is)
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { transform } from "esbuild";

const root = new URL("../", import.meta.url);

if (process.argv.includes("--prune")) {
  await rm(new URL("out/tab-icon.js", root), { force: true });
  console.log("out/tab-icon.js removed (the export loads the hashed copy in /assets/)");
} else {
  const source = await readFile(new URL("public/tab-icon.js", root), "utf8");
  const { code } = await transform(source, {
    loader: "js",
    minify: true,
    legalComments: "none",
    charset: "utf8",
    target: "es2020", // no newer syntax than the source's own; tsconfig's target too
  });
  const name = `${createHash("sha256").update(code).digest("hex").slice(0, 16)}.js`;
  const dir = new URL("public/assets/", root);
  await rm(dir, { recursive: true, force: true }); // drop copies from earlier builds
  await mkdir(dir, { recursive: true });
  await writeFile(new URL(name, dir), code);
  console.log(`tab icon: public/tab-icon.js (${source.length} B) -> public/assets/${name} (${code.length} B)`);
}
