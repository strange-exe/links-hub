// node --test scripts/tab-icon.test.mjs
// public/tab-icon.js is a plain browser script (identical copy in the portfolio repo); its timing is pure and
// exported for Node so the 7 s loop can be checked without a browser.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { phase, PERIOD } = createRequire(import.meta.url)("../public/tab-icon.js");

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

test("one loop is 7 s, like the old monogram", () => {
  assert.equal(PERIOD, 7000);
});

test("strokes draw in over 1.6 s, eased, then hold fully drawn", () => {
  near(phase(0).draw, 0);
  near(phase(800).draw, 0.5); // ease-in-out is symmetric: half time, half drawn
  assert.ok(phase(400).draw < 0.25, "starts slow");
  near(phase(1600).draw, 1);
  near(phase(4000).draw, 1);
  near(phase(4000).erase, 0);
});

test("fills fade in after the trace and are full during the hold", () => {
  near(phase(1600).fill, 0);
  near(phase(2000).fill, 1);
  near(phase(5599).fill, 1);
});

test("the erase starts at 5.6 s, ends at 6.6 s, then a blank beat until the loop restarts", () => {
  near(phase(5600).erase, 0);
  near(phase(6100).erase, 0.5);
  near(phase(6600).erase, 1);
  near(phase(5900).fill, 0);
  near(phase(6800).draw, 0);
  near(phase(6800).fill, 0);
  near(phase(7000).draw, 0); // wraps
  near(phase(7800).draw, 0.5);
});

// No black background in Chrome, Edge and Firefox, but Safari ignores prefers-color-scheme in favicons (WebKit bug
// 309949): the tile must be hidden only inside the two scheme rules, so Safari still draws the tile behind the mark.
test("app/icon.svg drops its tile only inside the light and dark scheme rules", async () => {
  const { readFileSync } = await import("node:fs");
  const svg = readFileSync(new URL("../app/icon.svg", import.meta.url), "utf8");
  assert.match(svg, /<rect class="tile"[^>]*fill="#0c0d0f"/);
  const css = svg.match(/<style>([\s\S]*?)<\/style>/)[1];
  const outside = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  assert.doesNotMatch(outside, /tile/, "the tile is hidden outside a scheme rule");
  for (const scheme of ["light", "dark"]) {
    assert.match(css, new RegExp(`@media \\(prefers-color-scheme: ${scheme}\\) \\{[^@]*\\.tile \\{ display: none \\}`));
  }
});
