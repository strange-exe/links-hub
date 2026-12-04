// Generates the viewer's test PDFs, so viewer tests never depend on the network. Run once with
// `node scripts/gen-fixture-pdf.mjs` and commit the output.
// - e2e/fixtures/resume-fixture.pdf: a two-page stand-in for the real resume, with an https and a mailto link.
// - e2e/fixtures/hostile-fixture.pdf: one page, built by hand, whose link annotations include unsafe schemes
//   (javascript:, data:, ftp:, tel:) next to one safe https link, plus a malformed-escape mailto with no text under
//   it. Only the https and the mailto may become clickable links.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const out = (name) => fileURLToPath(new URL(`../e2e/fixtures/${name}`, import.meta.url));
await mkdir(new URL("../e2e/fixtures/", import.meta.url), { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(`<!doctype html><html><body style="font-family:Arial,sans-serif;margin:48px">
  <h1>Fixture resume</h1><p>Test document for the links site viewer. Page one.</p>
  <p><a href="https://example.com/portfolio">example.com/portfolio</a></p>
  <p><a href="mailto:fixture@example.com">fixture@example.com</a></p>
  <div style="break-after:page"></div>
  <h1>Second page</h1><p>Fixture page two.</p>
</body></html>`);
await page.pdf({ path: out("resume-fixture.pdf"), format: "A4" });
await browser.close();
console.log("e2e/fixtures/resume-fixture.pdf written");

// A minimal PDF 1.4 file: one A4 page in Helvetica, one Link annotation per line of text.
const lines = [
  ["Safe link", "https://example.com/safe"],
  ["Script link", "javascript:void 0"],
  ["Data link", "data:text/html,hello"],
  ["Ftp link", "ftp://example.com/file"],
  ["Phone link", "tel:+10000000000"],
];
const content = [
  "BT /F1 24 Tf 72 760 Td (Hostile fixture) Tj ET",
  ...lines.map(([label], i) => `BT /F1 14 Tf 72 ${700 - i * 40} Td (${label}) Tj ET`),
].join("\n");
const annot = (rect, uri) => `<< /Type /Annot /Subtype /Link /Rect [${rect.join(" ")}] /Border [0 0 0] /A << /S /URI /URI (${uri}) >> >>`;
const annots = [
  ...lines.map(([, uri], i) => annot([70, 696 - i * 40, 160, 714 - i * 40], uri)),
  // A mailto with a malformed percent escape and no text under it, so the viewer names it from the URL
  // (decodeURIComponent throws on it; the viewer must still load and keep it as typed).
  annot([400, 100, 500, 120], "mailto:x%E0%A4%A"),
];
const objects = [
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R /Annots [${annots.map((_, i) => `${6 + i} 0 R`).join(" ")}] >>`,
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ...annots,
];
let pdf = "%PDF-1.4\n";
const offsets = objects.map((body, i) => {
  const at = pdf.length;
  pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  return at;
});
const xref = pdf.length;
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
pdf += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
await writeFile(out("hostile-fixture.pdf"), pdf, "latin1");
console.log("e2e/fixtures/hostile-fixture.pdf written");
