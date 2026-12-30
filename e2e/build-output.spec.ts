import { expect, test } from "@playwright/test";
import { transformSync } from "esbuild";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// Checks the production export in out/ itself (run `npm run build` first): minified HTML, no readable same-origin
// JS/CSS, every script and stylesheet a page loads behind a content-hashed or version-pinned path, and no source maps.
// File checks only, so they run once, under Chromium.
test.skip(({ browserName }) => browserName !== "chromium", "file checks, browser independent");

const OUT = path.resolve("out");
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
  );
const files = existsSync(OUT) ? walk(OUT) : [];
const rel = (f: string) => path.relative(OUT, f).split(path.sep).join("/");
const read = (f: string) => readFileSync(f, "utf8");
const html = files.filter((f) => f.endsWith(".html"));
const code = files.filter((f) => /\.(m?js|css)$/.test(f));

// React's own comment markers (text separators and Suspense boundaries) are part of hydration, not authored comments.
const REACT_MARKER = /^<!--(?: |\$|\/\$|\$\?|\$!|&|\/&)?-->$/;
// A content hash (Next's chunks, the tab icon) or a pinned version / build id directory (pdf.js, Next's manifests).
const HASHED = /(?:^|[/.-])[a-z0-9_-]{12,}\.(?:m?js|css)$|\/\d+\.\d+\.\d+\/[^/]+$|^_next\/static\/[A-Za-z0-9_-]{16,}\//;

/**
 * Minified: minifying it again saves under 15%. A readable file shrinks by half or more (comments, indentation,
 * long names); minified output re-minifies to within a few percent. Line shape can't tell them apart: Next's own
 * chunks keep multi-line CSS inside template strings. Files under 400 bytes are skipped (nothing to gain).
 */
function looksMinified(text: string, file: string) {
  if (text.length < 400) return true;
  const loader = file.endsWith(".css") ? "css" : "js";
  const again = transformSync(text, { loader, minify: true, legalComments: "inline", charset: "utf8" }).code;
  return again.length / text.length > 0.85;
}

test("the export exists", () => {
  expect(html.length, "run `npm run build` first").toBeGreaterThan(0);
});

test("every HTML page is minified", () => {
  for (const f of html) {
    const text = read(f);
    const comments = (text.match(/<!--[\s\S]*?-->/g) ?? []).filter((c) => !REACT_MARKER.test(c));
    expect(comments, rel(f)).toEqual([]);
    // Whitespace between tags, outside elements whose text is content.
    const markup = text.replace(/<(script|style|pre|textarea)\b[\s\S]*?<\/\1>/gi, "");
    expect(markup.match(/>\s*\n\s*</g) ?? [], rel(f)).toEqual([]);
    expect(markup.match(/>[ \t]{2,}</g) ?? [], rel(f)).toEqual([]);
  }
});

test("every same-origin JS and CSS file is minified and content-hashed", () => {
  expect(code.length).toBeGreaterThan(0);
  for (const f of code) {
    expect(looksMinified(read(f), f), `${rel(f)} is readable`).toBe(true);
    expect(rel(f), "not behind a hashed or versioned path").toMatch(HASHED);
  }
});

test("every script and stylesheet a page references exists and is hashed", () => {
  for (const f of html) {
    const text = read(f);
    const refs = [
      ...[...text.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]),
      ...[...text.matchAll(/<link\b[^>]*\bhref="([^"]+\.(?:m?js|css))"/g)].map((m) => m[1]),
    ].filter((u) => u.startsWith("/") && !u.startsWith("//"));
    expect(refs.length, rel(f)).toBeGreaterThan(0);
    for (const u of refs) {
      const p = u.split("?")[0].slice(1);
      expect(existsSync(path.join(OUT, p)), `${rel(f)} loads missing ${u}`).toBe(true);
      expect(p, `${rel(f)} loads ${u}`).toMatch(HASHED);
    }
  }
  // The readable source of the animated tab icon stays out of the export, and nothing points at it.
  expect(existsSync(path.join(OUT, "tab-icon.js"))).toBe(false);
  for (const f of files.filter((f) => /\.(html|txt)$/.test(f))) expect(read(f), rel(f)).not.toContain("/tab-icon.js");
});

test("no source maps are shipped", () => {
  expect(files.filter((f) => f.endsWith(".map")).map(rel)).toEqual([]);
  for (const f of files.filter((f) => /\.(m?js|css|html)$/.test(f))) {
    expect(read(f), rel(f)).not.toMatch(/[#@] sourceMappingURL=/);
  }
});
