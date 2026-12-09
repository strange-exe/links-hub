// npm run test:unit. The proof sentence under the status line (lib/proof.ts): numbers from the portfolio's site.json
// "stats", copied into lib/stats.json by scripts/sync-portfolio.mjs. Node strips the types from the .ts module.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { OSS_HREF, PROJECTS_HREF, hasOpenSource, parseStats, proofLine } from "../lib/proof.ts";

// The shape build.js writes in the portfolio's site.json (computeStats), lastPush included.
const feed = {
  projects: 29,
  demosUp: 26,
  mergedPrs: 10,
  mergedRepos: 3,
  openPrs: 6,
  openRepos: 3,
  lastPush: { id: "hub", title: "Hub", url: "https://github.com/strange-exe/hub", at: "2026-12-06T14:14:50Z" },
};
const counts = { projects: 29, demosUp: 26, mergedPrs: 10, mergedRepos: 3, openPrs: 6, openRepos: 3 };

test("parseStats keeps the six counts, in a fixed order, and drops everything else", () => {
  const parsed = parseStats({ extra: "x", ...feed });
  assert.deepEqual(parsed, counts);
  assert.deepEqual(Object.keys(parsed), ["projects", "demosUp", "mergedPrs", "mergedRepos", "openPrs", "openRepos"]);
});

test("parseStats throws on anything that isn't a stats object", () => {
  for (const bad of [null, undefined, [], "29", 29, true]) assert.throws(() => parseStats(bad), /stats is not an object/, String(bad));
});

test("parseStats throws unless every count is a non-negative whole number", () => {
  for (const key of Object.keys(counts)) {
    const { [key]: _, ...missing } = counts;
    assert.throws(() => parseStats(missing), new RegExp(`stats\\.${key}`), `${key} missing`);
    for (const bad of [-1, 1.5, "29", null, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, true, [1], {}])
      assert.throws(() => parseStats({ ...counts, [key]: bad }), new RegExp(`stats\\.${key}`), `${key}=${String(bad)}`);
  }
  assert.deepEqual(parseStats({ ...counts, demosUp: 0, mergedPrs: 0, mergedRepos: 0, openPrs: 0, openRepos: 0 }).mergedPrs, 0);
});

test("parseStats throws when the counts contradict each other", () => {
  assert.throws(() => parseStats({ ...counts, demosUp: 30 }), /demosUp/);
  assert.throws(() => parseStats({ ...counts, mergedRepos: 11 }), /mergedRepos/);
  assert.throws(() => parseStats({ ...counts, mergedRepos: 0 }), /mergedRepos/);
  assert.throws(() => parseStats({ ...counts, mergedPrs: 0 }), /mergedRepos/);
  assert.throws(() => parseStats({ ...counts, openRepos: 7 }), /openRepos/);
  assert.throws(() => parseStats({ ...counts, openPrs: 0 }), /openRepos/);
});

test("proofLine words the real numbers and links to the portfolio's own sections", () => {
  assert.deepEqual(proofLine(counts), {
    projects: { text: "29 projects, 26 with live demos", href: "https://portfolio.abhinesh.codes/#projects" },
    merged: { text: "10 pull requests merged upstream", href: "https://portfolio.abhinesh.codes/#open-source" },
  });
  assert.equal(PROJECTS_HREF, "https://portfolio.abhinesh.codes/#projects");
  assert.equal(OSS_HREF, "https://portfolio.abhinesh.codes/#open-source");
});

test("proofLine uses the singular for one", () => {
  const line = proofLine({ ...counts, projects: 1, demosUp: 1, mergedPrs: 1, mergedRepos: 1 });
  assert.equal(line.projects.text, "1 project, 1 with a live demo");
  assert.equal(line.merged.text, "1 pull request merged upstream");
});

test("proofLine hides a zero instead of printing it, and never counts open pull requests as merged", () => {
  assert.equal(proofLine({ ...counts, demosUp: 0 }).projects.text, "29 projects");
  const noMerged = proofLine({ ...counts, mergedPrs: 0, mergedRepos: 0 });
  assert.equal(noMerged.merged, null);
  assert.ok(!JSON.stringify(noMerged).includes("pull request"), "open pull requests leaked into the sentence");
  assert.equal(proofLine({ ...counts, projects: 0, demosUp: 0 }).projects, null);
  assert.equal(proofLine({ ...counts, projects: 0, demosUp: 0, mergedPrs: 0, mergedRepos: 0 }), null);
});

test("proofLine renders nothing for missing or malformed stats, never a placeholder number", () => {
  for (const bad of [null, undefined, {}, { ...counts, projects: -1 }, { ...counts, demosUp: 99 }, "29 projects"]) assert.equal(proofLine(bad), null, JSON.stringify(bad));
});

// The command menu's "Open source work" entry: the portfolio hides its section when there are no PRs, so the menu
// must not offer a jump to it either (and malformed stats offer nothing, like the proof sentence).
test("hasOpenSource: true only for valid stats with a merged or open pull request", () => {
  assert.equal(hasOpenSource(counts), true);
  assert.equal(hasOpenSource({ ...counts, mergedPrs: 0, mergedRepos: 0 }), true, "open PRs alone still fill the section");
  assert.equal(hasOpenSource({ ...counts, mergedPrs: 0, mergedRepos: 0, openPrs: 0, openRepos: 0 }), false);
  for (const bad of [null, undefined, {}, { ...counts, openPrs: "6" }]) assert.equal(hasOpenSource(bad), false, JSON.stringify(bad));
});

test("the menu takes its Open source entry from the page, and links it with OSS_HREF", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  const menu = readFileSync(new URL("../components/CommandPalette.tsx", import.meta.url), "utf8");
  assert.match(page, /<CommandPalette openSource=\{hasOpenSource\(stats\)\} \/>/);
  assert.match(menu, /href: OSS_HREF/);
  assert.doesNotMatch(menu, /#open-source/, "one place for the target: lib/proof.ts");
});

test("the committed lib/stats.json is null or a valid stats block", () => {
  const committed = JSON.parse(readFileSync(new URL("../lib/stats.json", import.meta.url), "utf8"));
  if (committed !== null) assert.deepEqual(parseStats(committed), committed);
});
