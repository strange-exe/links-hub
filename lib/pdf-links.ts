// Pure helpers for the resume viewer's link and reading layers (components/ResumeViewer.tsx). No imports, so
// Node's type stripping can run them in scripts/pdf-links.test.mjs as well as the bundler.

/** Protocols a link from the PDF may use. Everything else (javascript:, data:, file:, tel:, ftp:...) is dropped. */
const SAFE_PROTOCOLS = new Set(["https:", "http:", "mailto:"]);

/** Returns a normalised href when `raw` is an absolute https:, http: or mailto: URL, otherwise null. */
export function safeHref(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  return SAFE_PROTOCOLS.has(url.protocol) ? url.href : null;
}

/** Decodes percent escapes, or returns `s` as written when an escape is malformed (decodeURIComponent throws). */
function decodeOrRaw(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** A short visible-style name for a link that has no text under it on the page. */
export function linkLabel(href: string): string {
  const url = new URL(href);
  if (url.protocol === "mailto:") return decodeOrRaw(url.pathname);
  const host = url.hostname.replace(/^www\./, "");
  const rest = `${url.pathname}${url.search}`.replace(/\/$/, "");
  return host + rest;
}

/** Turns a rectangle in page CSS pixels at scale 1 ([x1, y1, x2, y2], any corner order) into percentages of the page. */
export function percentBox(rect: number[], pageWidth: number, pageHeight: number) {
  const [x1, y1, x2, y2] = rect;
  const pct = (n: number, of: number) => `${((100 * n) / of).toFixed(3)}%`;
  return {
    left: pct(Math.min(x1, x2), pageWidth),
    top: pct(Math.min(y1, y2), pageHeight),
    width: pct(Math.abs(x2 - x1), pageWidth),
    height: pct(Math.abs(y2 - y1), pageHeight),
  };
}

/** The parts of a pdf.js text item these helpers read. `transform[4..5]` is the baseline origin in PDF user space. */
export type TextItemLike = { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean };
/** A link annotation: its safe href and its rectangle in PDF user space ([x1, y1, x2, y2]). */
export type LinkLike = { href: string; rect: number[] };
export type Segment = { kind: "text"; text: string } | { kind: "link"; link: number; text: string };

/** The link (index) whose rectangle covers at least half of the item's width on the same line, or -1. */
function coveringLink(item: TextItemLike, links: LinkLike[]): number {
  if (!item.str.trim() || item.width <= 0) return -1;
  const x = item.transform[4];
  const y = item.transform[5];
  const h = item.height > 0 ? item.height : 1;
  return links.findIndex(({ rect }) => {
    const [lx1, lx2] = [Math.min(rect[0], rect[2]), Math.max(rect[0], rect[2])];
    const [ly1, ly2] = [Math.min(rect[1], rect[3]), Math.max(rect[1], rect[3])];
    const across = Math.min(x + item.width, lx2) - Math.max(x, lx1);
    const down = Math.min(y + h, ly2) - Math.max(y - h * 0.25, ly1);
    return across >= item.width * 0.5 && down > 0;
  });
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * The page's text in reading order with each link placed where its text is, so a screen reader hears every word
 * once: either as plain text or as the link's name. Links with no text under them come last, named from the URL.
 * Items are joined as pdf.js delivers them (it already inserts the spaces between words), with a space per line end.
 */
export function pageReading(items: TextItemLike[], links: LinkLike[]): Segment[] {
  const out: Segment[] = [];
  const linkSegment = new Map<number, Extract<Segment, { kind: "link" }>>();
  let buffer = "";
  const flush = () => {
    const text = tidy(buffer);
    if (text) out.push({ kind: "text", text });
    buffer = "";
  };
  for (const item of items) {
    const piece = item.str + (item.hasEOL ? " " : "");
    const k = coveringLink(item, links);
    if (k < 0) {
      buffer += piece;
      continue;
    }
    const seg = linkSegment.get(k);
    if (seg) {
      seg.text += piece;
      continue;
    }
    flush();
    const created = { kind: "link" as const, link: k, text: piece };
    linkSegment.set(k, created);
    out.push(created);
  }
  flush();
  links.forEach((link, k) => {
    if (!linkSegment.has(k)) out.push({ kind: "link", link: k, text: "" });
  });
  for (const seg of out) if (seg.kind === "link") seg.text = tidy(seg.text) || linkLabel(links[seg.link].href);
  return out;
}
