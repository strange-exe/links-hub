// Copies the featured project and the proof sentence's counts from the portfolio into lib/featured.json and
// lib/stats.json.
// The portfolio (portfolio.abhinesh.codes, repo strange-exe.github.io) decides what's pinned: its build writes
// projects.json, and the first pinned project there is the one this page features. Its build also writes site.json,
// whose "stats" block (project, live demo and pull request counts) the status line's proof sentence shows. Both files
// are committed, so `npm run build` never needs the network; .github/workflows/sync-portfolio.yml runs this on a
// schedule and commits changes.
// Usage: node scripts/sync-portfolio.mjs [--check]   (--check: exit 1 if a file is out of date, write nothing)
//        EXPECT_SHA256=<hex> node scripts/sync-portfolio.mjs   (wait until the live projects.json has this hash)
//        EXPECT_SITE_SHA256=<hex> ...                          (and the live site.json has this one)
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseStats } from "../lib/proof.ts";

// Fetched from the portfolio's own host: the apex abhinesh.codes is a separate hub that only redirects here.
export const SOURCE = "https://portfolio.abhinesh.codes/projects.json";
export const SITE_SOURCE = "https://portfolio.abhinesh.codes/site.json";
const LIB = new URL("../lib/", import.meta.url);

const httpsUrl = (value) => {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
};

const ELLIPSIS = String.fromCodePoint(0x2026);

/** Plain text, at most `max` characters: whole sentences when they fit, else whole words and an ellipsis. */
const text = (value, max) => {
  if (typeof value !== "string") return "";
  const s = value.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const sentences = s.slice(0, max + 1).match(/^.*[.!?](?= )/);
  if (sentences) return sentences[0];
  return s.slice(0, s.lastIndexOf(" ", max - 1)).replace(/[\s,;:]+$/, "") + ELLIPSIS;
};

/** Maps projects.json to the card's shape. Throws when nothing usable is pinned, so a bad feed never ships. */
export function toFeatured(projects) {
  if (!Array.isArray(projects)) throw new Error("projects.json is not a list");
  const p = projects.find((x) => x?.pinned) ?? projects.find((x) => x?.featured_order === 0);
  if (!p) throw new Error("projects.json has no pinned or featured project");
  const featured = {
    title: text(p.title, 80),
    // The tagline is written for cards (and uses **bold** markdown, stripped here); fall back to the description.
    summary: text(p.tagline, 160) || text(p.description, 160),
    stack: (Array.isArray(p.stack) ? p.stack : []).filter((s) => typeof s === "string").slice(0, 3).map((s) => text(s, 40)),
    live: httpsUrl(p.demo_url),
    source: httpsUrl(p.github_url),
  };
  if (!featured.title || !featured.summary || !featured.source) {
    throw new Error(`pinned project "${p.id}" lacks a title, summary or https GitHub URL`);
  }
  return featured;
}

/**
 * Reads projects.json. With `expect` (the sha256 of the file the portfolio just committed, sent by its build),
 * retries until the live file has that hash: GitHub Pages deploys a minute or two after the push and its CDN
 * caches for 10 minutes, so an early read would copy the old project. The hash in the query string gives
 * each version its own cache entry.
 */
export async function fetchProjects({ expect, tries = 24, delayMs = 30_000, fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  if (expect !== undefined && !/^[0-9a-f]{64}$/.test(expect)) throw new Error("expected hash is not a sha256 hex string");
  const url = expect ? `${SOURCE}?v=${expect}` : SOURCE;
  for (let attempt = 1; ; attempt++) {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
    if (!res.ok) throw new Error(`${SOURCE}: HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!expect || createHash("sha256").update(bytes).digest("hex") === expect) return JSON.parse(bytes.toString("utf8"));
    if (attempt >= tries) throw new Error(`projects.json ${expect.slice(0, 12)} still not deployed after ${tries} tries`);
    console.log(`projects.json not deployed yet (try ${attempt}/${tries}); waiting`);
    await sleep(delayMs);
  }
}

/**
 * Reads site.json. With `expectSite` (the sha256 of the site.json the portfolio just committed), retries until the
 * live file has that hash, like fetchProjects: a build that changes only site.json leaves projects.json's hash as it
 * was, so that hash alone can't tell a fresh site.json from the old one. Without it, the projects hash (when there is
 * one) still gives the request its own cache entry.
 */
export async function fetchSite({ expect, expectSite, tries = 24, delayMs = 30_000, fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  if (expectSite !== undefined && !/^[0-9a-f]{64}$/.test(expectSite)) throw new Error("expected site.json hash is not a sha256 hex string");
  const v = expectSite ?? expect;
  const url = v ? `${SITE_SOURCE}?v=${v}` : SITE_SOURCE;
  for (let attempt = 1; ; attempt++) {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
    if (!res.ok) throw new Error(`${SITE_SOURCE}: HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!expectSite || createHash("sha256").update(bytes).digest("hex") === expectSite) return JSON.parse(bytes.toString("utf8"));
    if (attempt >= tries) throw Object.assign(new Error(`site.json ${expectSite.slice(0, 12)} still not deployed after ${tries} tries`), { stale: true });
    console.log(`site.json not deployed yet (try ${attempt}/${tries}); waiting`);
    await sleep(delayMs);
  }
}

/** The six counts from site.json's "stats" (validated by lib/proof.ts, which throws on a malformed block), or null
 *  when site.json has no "stats" yet (a portfolio build from before the block existed). */
export function toStats(site) {
  if (typeof site !== "object" || site === null || Array.isArray(site)) throw new Error("site.json is not an object");
  return "stats" in site ? parseStats(site.stats) : null;
}

/** The next lib/stats.json: the new counts, or the current file unchanged (and a warning) while stats are missing. */
export function statsFile(site, current) {
  const stats = toStats(site);
  if (stats === null) return { text: current, warning: 'site.json has no "stats" yet; lib/stats.json left unchanged' };
  return { text: JSON.stringify(stats, null, 2) + "\n", warning: null };
}

/**
 * Fetches both feeds and works out both files before writing either, so a bad feed changes nothing. Returns the files
 * it wrote (`changed`) or, with `check`, the files that are out of date (`outOfDate`). File names are inside lib/.
 */
export async function sync({
  expect,
  expectSite,
  check = false,
  fetchImpl = fetch,
  sleep,
  readText = (name) => readFile(new URL(name, LIB), "utf8").catch(() => ""),
  writeText = (name, text) => writeFile(new URL(name, LIB), text),
  log = console.log,
  warn = console.warn,
} = {}) {
  // Checked before anything is fetched: a malformed hash from the dispatch fails the run instead of being swallowed
  // below as an unreachable site.json.
  if (expectSite !== undefined && !/^[0-9a-f]{64}$/.test(expectSite)) throw new Error("expected site.json hash is not a sha256 hex string");
  const projects = await fetchProjects({ expect, fetchImpl, ...(sleep ? { sleep } : {}) });
  const featured = JSON.stringify(toFeatured(projects), null, 2) + "\n";
  // A Windows checkout with core.autocrlf has CRLF files; the content, not the line endings, decides "changed".
  const read = async (name) => (await readText(name)).replace(/\r\n/g, "\n");
  const currentStats = await read("stats.json");
  // An unreachable site.json (HTTP error, timeout, network) must not hold back the featured card: keep the current
  // stats and warn. A feed that arrives but is malformed (bad JSON, bad counts), or never reaches the dispatched
  // hash (stale), still stops the whole sync, so the run goes red; the hourly schedule then retries.
  let site;
  try {
    site = await fetchSite({ expect, expectSite, fetchImpl, ...(sleep ? { sleep } : {}) });
  } catch (err) {
    if (err instanceof SyntaxError || err.stale) throw err;
    site = undefined;
    warn(`warning: site.json could not be fetched (${err.message}); lib/stats.json left unchanged`);
  }
  const stats = site === undefined ? { text: currentStats, warning: null } : statsFile(site, currentStats);
  if (stats.warning) warn(`warning: ${stats.warning}`);

  const files = [
    ["featured.json", featured],
    ["stats.json", stats.text],
  ];
  const changed = [];
  for (const [name, next] of files) {
    const current = name === "stats.json" ? currentStats : await read(name);
    if (next === current) log(`lib/${name} is up to date`);
    else changed.push([name, next]);
  }
  if (check) {
    for (const [name] of changed) warn(`lib/${name} is out of date; run node scripts/sync-portfolio.mjs`);
    return { changed: [], outOfDate: changed.map(([name]) => name) };
  }
  for (const [name, next] of changed) {
    await writeText(name, next);
    log(`lib/${name} updated:\n${next}`);
  }
  return { changed: changed.map(([name]) => name), outOfDate: [] };
}

async function main() {
  const { outOfDate } = await sync({
    expect: process.env.EXPECT_SHA256 || undefined,
    expectSite: process.env.EXPECT_SITE_SHA256 || undefined,
    check: process.argv.includes("--check") });
  if (outOfDate.length) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
