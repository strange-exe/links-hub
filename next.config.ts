import { readdirSync } from "node:fs";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

const nextConfig: NextConfig = {
  // Static HTML/CSS/JS in out/: no server needed to host the page.
  output: "export",
  // Emits /index.html style paths, which every static host serves without rewrites.
  trailingSlash: true,
  // Explicit, so a future edit can't silently publish source maps.
  productionBrowserSourceMaps: false,
  poweredByHeader: false,
};

// Production build only: the path of the minified, content-hashed tab icon script that scripts/build-tab-icon.mjs
// wrote in npm's prebuild. `env` inlines it into app/layout.tsx at build time (a legacy option, still supported in
// Next 16; nothing about it reaches the browser except the path itself). Dev gets no value, so the layout falls back to
// the readable /tab-icon.js there, as before.
// Docs: https://nextjs.org/docs/app/api-reference/config/next-config-js#phase and .../next-config-js/env
function tabIconSrc() {
  let files: string[] = [];
  try {
    files = readdirSync("public/assets").filter((f) => f.endsWith(".js"));
  } catch {}
  if (files.length !== 1) {
    throw new Error(`public/assets/ holds ${files.length} tab icon scripts, expected 1: build with \`npm run build\``);
  }
  return `/assets/${files[0]}`;
}

export default function config(phase: string): NextConfig {
  if (phase !== PHASE_PRODUCTION_BUILD) return nextConfig;
  return { ...nextConfig, env: { TAB_ICON_SRC: tabIconSrc() } };
}
