// npm run test:unit. Node strips the types from the .ts module (Node 22.18+ / 23.6+; CI runs lts/*).
import test from "node:test";
import assert from "node:assert/strict";
import { linkLabel, pageReading, percentBox, safeHref } from "../lib/pdf-links.ts";

test("safeHref keeps https, http and mailto only", () => {
  assert.equal(safeHref("https://example.com/a"), "https://example.com/a");
  assert.equal(safeHref("http://example.com"), "http://example.com/");
  assert.equal(safeHref("mailto:me@example.com"), "mailto:me@example.com");
  for (const bad of [
    "javascript:alert(1)",
    " JavaScript:alert(1)",
    "data:text/html,<b>x</b>",
    "vbscript:x",
    "file:///etc/passwd",
    "ftp://example.com/",
    "tel:+100",
    "/relative/path",
    "",
    undefined,
    null,
    42,
    "https://" + "a".repeat(3000),
  ]) {
    assert.equal(safeHref(bad), null, String(bad).slice(0, 40));
  }
});

test("linkLabel names a link from its URL", () => {
  assert.equal(linkLabel("https://www.linkedin.com/in/someone/"), "linkedin.com/in/someone");
  assert.equal(linkLabel("https://portfolio.abhinesh.codes/"), "portfolio.abhinesh.codes");
  assert.equal(linkLabel("mailto:me@example.com"), "me@example.com");
});

test("linkLabel keeps a malformed mailto escape as typed instead of throwing", () => {
  // safeHref accepts it (the URL parser keeps a mailto path's escapes as they are); decodeURIComponent would throw.
  const href = safeHref("mailto:x%E0%A4%A");
  assert.equal(href, "mailto:x%E0%A4%A");
  assert.equal(linkLabel(href), "x%E0%A4%A");
  // A link with no text under it is named from its URL, so pageReading must not throw either.
  const segs = pageReading([], [{ href, rect: [0, 0, 1, 1] }]);
  assert.deepEqual(segs, [{ kind: "link", link: 0, text: "x%E0%A4%A" }]);
});

test("percentBox normalises corners into page percentages", () => {
  assert.deepEqual(percentBox([60, 40, 10, 20], 100, 200), { left: "10.000%", top: "10.000%", width: "50.000%", height: "10.000%" });
});

// Items shaped like pdf.js text content: baseline origin at transform[4..5], PDF user space (y up).
const item = (str, x, y, width, extra = {}) => ({ str, transform: [9, 0, 0, 9, x, y], width, height: 9, ...extra });
const DOT = String.fromCodePoint(0xb7); // the middle dot separating links on the real resume

test("pageReading puts each link where its text is, once, and names it from that text", () => {
  const items = [
    item("Name", 40, 800, 60, { hasEOL: true }),
    item("me@example.com", 40, 760, 96),
    item(" ", 136, 760, 4),
    item(DOT, 140, 760, 4),
    item(" ", 144, 760, 4),
    // A ligature split ("exec" + "fl" + "ow...") must join without spaces inside the link name.
    item("exec", 148, 760, 16),
    item("fl", 164, 760, 4),
    item("ow.example.com", 168, 760, 60),
    item(" tail", 228, 760, 20),
  ];
  const links = [
    { href: "mailto:me@example.com", rect: [40, 759, 136, 767] },
    { href: "https://execflow.example.com/", rect: [148, 759, 228, 767] },
    { href: "https://no-text.example.com/x/", rect: [10, 10, 20, 20] },
  ];
  const segs = pageReading(items, links);
  assert.deepEqual(
    segs.map((s) => (s.kind === "link" ? `[${s.link}:${s.text}]` : s.text)),
    ["Name", "[0:me@example.com]", DOT, "[1:execflow.example.com]", "tail", "[2:no-text.example.com/x]"],
  );
  // Every word appears once across the segments: no duplicate announcement of link text.
  const all = segs.map((s) => s.text).join(" ");
  assert.equal(all.split("me@example.com").length - 1, 1);
});

test("pageReading without links is the page text with line ends as spaces", () => {
  const segs = pageReading([item("Line one", 0, 100, 50, { hasEOL: true }), item("Line two", 0, 80, 50)], []);
  assert.deepEqual(segs, [{ kind: "text", text: "Line one Line two" }]);
});

test("a wide text run only partly under a link stays text; the link is named from its URL", () => {
  const segs = pageReading([item("Email: me@example.com", 0, 100, 200)], [{ href: "mailto:me@example.com", rect: [120, 99, 200, 108] }]);
  assert.deepEqual(segs, [
    { kind: "text", text: "Email: me@example.com" },
    { kind: "link", link: 0, text: "me@example.com" },
  ]);
});
