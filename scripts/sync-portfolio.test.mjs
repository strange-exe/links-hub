// npm run test:unit
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { SITE_SOURCE, SOURCE, fetchProjects, fetchSite, statsFile, sync, toFeatured, toStats } from "./sync-portfolio.mjs";

const sha = (s) => createHash("sha256").update(s).digest("hex");
// A fake fetch serving `bodies` in turn (the last one repeats), recording the URLs asked for.
const server = (bodies) => {
  const urls = [];
  const impl = async (url) => {
    urls.push(String(url));
    const body = bodies[Math.min(urls.length - 1, bodies.length - 1)];
    return new Response(body, { status: 200 });
  };
  return { impl, urls };
};
const noSleep = async () => {};

// The apex abhinesh.codes is now a separate hub that 301-redirects old portfolio paths: read the portfolio directly.
test("reads projects.json from portfolio.abhinesh.codes, not the redirecting apex", async () => {
  assert.equal(SOURCE, "https://portfolio.abhinesh.codes/projects.json");
  const s = server(["[]"]);
  await fetchProjects({ fetchImpl: s.impl, sleep: noSleep });
  assert.deepEqual(s.urls, ["https://portfolio.abhinesh.codes/projects.json"]);
});

test("without an expected hash, fetches once", async () => {
  const s = server(['[{"a":1}]']);
  assert.deepEqual(await fetchProjects({ fetchImpl: s.impl, sleep: noSleep }), [{ a: 1 }]);
  assert.equal(s.urls.length, 1);
});

test("waits until the live file matches the expected hash, with a cache-busting URL", async () => {
  const fresh = '[{"id":"new"}]';
  const s = server(['[{"id":"old"}]', '[{"id":"old"}]', fresh]);
  assert.deepEqual(await fetchProjects({ expect: sha(fresh), fetchImpl: s.impl, sleep: noSleep }), [{ id: "new" }]);
  assert.equal(s.urls.length, 3);
  assert.ok(s.urls.every((u) => u.includes(`v=${sha(fresh)}`)), s.urls.join());
});

test("gives up after the last try instead of copying a stale file", async () => {
  const s = server(['[{"id":"old"}]']);
  await assert.rejects(fetchProjects({ expect: sha("x"), tries: 4, fetchImpl: s.impl, sleep: noSleep }), /still not deployed after 4 tries/);
  assert.equal(s.urls.length, 4);
});

test("rejects an expected hash that isn't 64 hex characters", async () => {
  const s = server(["[]"]);
  await assert.rejects(fetchProjects({ expect: "abc;rm -rf", fetchImpl: s.impl, sleep: noSleep }), /not a sha256/);
  assert.equal(s.urls.length, 0);
});

const revlens = {
  id: "revlens-ai",
  title: "Revlens AI",
  description: "Long description.",
  tagline: "**AI-powered review intelligence** for homestay owners.",
  stack: ["Python", "FastAPI", "JavaScript", "PostgreSQL"],
  demo_url: "https://revlens.abhinesh.codes/",
  github_url: "https://github.com/strange-exe/revlens-ai",
  pinned: true,
  featured_order: 0,
};

test("maps the first pinned project to the card", () => {
  const other = { ...revlens, id: "epoch", title: "Epoch", pinned: false, featured_order: 1 };
  assert.deepEqual(toFeatured([other, revlens]), {
    title: "Revlens AI",
    summary: "AI-powered review intelligence for homestay owners.",
    stack: ["Python", "FastAPI", "JavaScript"],
    live: "https://revlens.abhinesh.codes/",
    source: "https://github.com/strange-exe/revlens-ai",
  });
});

test("falls back to the first featured project, and to the description", () => {
  const p = { ...revlens, pinned: false, tagline: null };
  assert.equal(toFeatured([p]).summary, "Long description.");
});

test("shortens long summaries to whole sentences, or whole words", () => {
  const long = "ExecFlow is a code editor in the browser for students. It runs Python and C on your own device and works offline as an installable web app, and it turns code into flowcharts you can step through.";
  assert.equal(toFeatured([{ ...revlens, tagline: null, description: long }]).summary, "ExecFlow is a code editor in the browser for students.");
  const words = toFeatured([{ ...revlens, tagline: null, description: "word ".repeat(60) }]).summary;
  assert.ok(words.length <= 160 && words.endsWith("word" + String.fromCodePoint(0x2026)), words);
});

test("drops non-https links instead of rendering them", () => {
  const p = toFeatured([{ ...revlens, demo_url: "javascript:alert(1)" }]);
  assert.equal(p.live, null);
  assert.throws(() => toFeatured([{ ...revlens, github_url: "http://github.com/x" }]), /https GitHub URL/);
});

test("refuses a feed with nothing usable", () => {
  assert.throws(() => toFeatured({}), /not a list/);
  assert.throws(() => toFeatured([{ ...revlens, pinned: false, featured_order: null }]), /no pinned/);
  assert.throws(() => toFeatured([{ ...revlens, title: "" }]), /lacks/);
});

// ---------- stats: the portfolio's site.json "stats" block, copied into lib/stats.json ----------

const counts = { projects: 29, demosUp: 26, mergedPrs: 10, mergedRepos: 3, openPrs: 6, openRepos: 3 };
const lastPush = { id: "hub", title: "Hub", url: "https://github.com/strange-exe/hub", at: "2026-12-06T14:14:50Z" };
const site = (stats) => JSON.stringify({ generated: "2026-12-07T06:30:51.265Z", ...(stats === undefined ? {} : { stats }), skills: [], contributions: [] });

test("reads site.json from portfolio.abhinesh.codes, cache-busted with the projects hash when there is one", async () => {
  assert.equal(SITE_SOURCE, "https://portfolio.abhinesh.codes/site.json");
  const plain = server([site(counts)]);
  assert.deepEqual((await fetchSite({ fetchImpl: plain.impl })).stats, counts);
  assert.deepEqual(plain.urls, ["https://portfolio.abhinesh.codes/site.json"]);
  const busted = server([site(counts)]);
  await fetchSite({ expect: sha("x"), fetchImpl: busted.impl });
  assert.deepEqual(busted.urls, [`https://portfolio.abhinesh.codes/site.json?v=${sha("x")}`]);
  await assert.rejects(fetchSite({ fetchImpl: async () => new Response("no", { status: 404 }) }), /site\.json: HTTP 404/);
});

// A portfolio build that changes only site.json (a pull request merged, a demo went down) leaves projects.json's hash
// as it was, so that hash matches the old live file at once: site.json needs its own hash to wait on.
test("with site.json's own hash, waits until the live site.json matches it, cache-busted with that hash", async () => {
  const old = site({ ...counts, demosUp: 26 });
  const fresh = site({ ...counts, demosUp: 25 });
  const s = server([old, old, fresh]);
  const got = await fetchSite({ expect: sha("projects"), expectSite: sha(fresh), fetchImpl: s.impl, sleep: noSleep });
  assert.equal(got.stats.demosUp, 25);
  assert.equal(s.urls.length, 3);
  assert.ok(s.urls.every((u) => u === `${SITE_SOURCE}?v=${sha(fresh)}`), s.urls.join());
});

test("gives up on site.json after the last try, and rejects a site hash that isn't 64 hex characters", async () => {
  const s = server([site(counts)]);
  await assert.rejects(fetchSite({ expectSite: sha("x"), tries: 3, fetchImpl: s.impl, sleep: noSleep }), /site\.json \w{12} still not deployed after 3 tries/);
  assert.equal(s.urls.length, 3);
  const none = server([site(counts)]);
  await assert.rejects(fetchSite({ expectSite: "abc;rm -rf", fetchImpl: none.impl, sleep: noSleep }), /not a sha256/);
  assert.equal(none.urls.length, 0);
});

test("sync waits for the dispatched site.json even when projects.json did not change", async () => {
  const fresh = site({ ...counts, demosUp: 25 });
  const bodies = [site(counts), fresh];
  let siteCalls = 0;
  const written = {};
  await sync({
    expect: sha(JSON.stringify([revlens])),
    expectSite: sha(fresh),
    sleep: noSleep,
    fetchImpl: async (url) => new Response(String(url).includes("site.json") ? bodies[Math.min(siteCalls++, 1)] : JSON.stringify([revlens])),
    readText: async (name) => ({ "featured.json": featuredText, "stats.json": countsText })[name] ?? "",
    writeText: async (name, text) => { written[name] = text; },
    log: () => {},
    warn: () => {},
  });
  assert.equal(siteCalls, 2);
  assert.deepEqual(Object.keys(written), ["stats.json"]);
  assert.equal(JSON.parse(written["stats.json"]).demosUp, 25);
});

// Unreachable is not the same as stale: a site.json that never reaches the dispatched hash, or a malformed hash, must
// fail the run (red in Actions), not pass as a quiet warning that looks like the stale-sync bug.
test("sync fails when the dispatched site.json never deploys, or its hash is malformed, and writes nothing", async () => {
  for (const [expectSite, pattern] of [[sha("never"), /still not deployed/], ["abc;rm -rf", /not a sha256/]]) {
    const written = {};
    let fetched = 0;
    await assert.rejects(
      sync({
        expectSite,
        sleep: noSleep,
        fetchImpl: async (url) => { fetched++; return new Response(String(url).includes("site.json") ? site(counts) : JSON.stringify([revlens])); },
        readText: async () => "",
        writeText: async (name, text) => { written[name] = text; },
        log: () => {},
        warn: () => {},
      }),
      pattern,
    );
    assert.deepEqual(written, {});
    if (expectSite.length !== 64) assert.equal(fetched, 0, "a malformed hash is refused before any fetch");
  }
});

test("toStats copies the six counts and leaves lastPush behind; null when site.json has no stats yet", () => {
  assert.deepEqual(toStats(JSON.parse(site({ ...counts, lastPush }))), counts);
  assert.equal(toStats(JSON.parse(site(undefined))), null);
  for (const bad of [null, [], "x"]) assert.throws(() => toStats(bad), /site\.json is not an object/);
});

test("toStats throws on a malformed stats block, so a bad feed never ships", () => {
  assert.throws(() => toStats({ stats: null }), /stats is not an object/);
  assert.throws(() => toStats({ stats: { ...counts, projects: -1 } }), /stats\.projects/);
  assert.throws(() => toStats({ stats: { ...counts, mergedPrs: 2.5 } }), /stats\.mergedPrs/);
  assert.throws(() => toStats({ stats: { ...counts, openPrs: "6" } }), /stats\.openPrs/);
  assert.throws(() => toStats({ stats: { ...counts, demosUp: 30 } }), /demosUp/);
});

test("statsFile: the new block as pretty JSON, or the current file kept with a warning while stats are missing", () => {
  assert.deepEqual(statsFile({ stats: { ...counts, lastPush } }, "old\n"), { text: JSON.stringify(counts, null, 2) + "\n", warning: null });
  const kept = statsFile({ skills: [] }, "old\n");
  assert.equal(kept.text, "old\n");
  assert.match(kept.warning, /no "stats".*lib\/stats\.json left unchanged/);
});

/** Runs sync() against fake files and a fake portfolio. */
async function runSync({ projects = JSON.stringify([revlens]), siteBody, siteStatus = 200, siteDown = false, files = {}, check = false, written = {} }) {
  const logs = { log: [], warn: [] };
  const result = await sync({
    check,
    fetchImpl: async (url) => {
      if (!String(url).includes("site.json")) return new Response(projects, { status: 200 });
      if (siteDown) throw new TypeError("fetch failed");
      return new Response(siteBody, { status: siteStatus });
    },
    readText: async (name) => files[name] ?? "",
    writeText: async (name, text) => {
      written[name] = text;
    },
    log: (m) => logs.log.push(m),
    warn: (m) => logs.warn.push(m),
  });
  return { result, written, logs };
}
const featuredText = JSON.stringify(toFeatured([revlens]), null, 2) + "\n";
const countsText = JSON.stringify(counts, null, 2) + "\n";

test("sync writes lib/stats.json when the live stats changed", async () => {
  const { written, result } = await runSync({ siteBody: site({ ...counts, lastPush }), files: { "featured.json": featuredText, "stats.json": "null\n" } });
  assert.deepEqual(written, { "stats.json": countsText });
  assert.deepEqual(result.changed, ["stats.json"]);
});

test("sync keeps lib/stats.json and warns while the live site.json has no stats, and still syncs the featured project", async () => {
  const { written, logs } = await runSync({ siteBody: site(undefined), files: { "featured.json": "old\n", "stats.json": countsText } });
  assert.deepEqual(Object.keys(written), ["featured.json"]);
  assert.equal(logs.warn.length, 1);
  assert.match(logs.warn[0], /no "stats"/);
});

test("sync still copies the featured project when site.json is unreachable, keeping lib/stats.json with a warning", async () => {
  for (const opts of [{ siteStatus: 503, siteBody: "busy" }, { siteDown: true }]) {
    const { written, logs } = await runSync({ ...opts, files: { "featured.json": "old\n", "stats.json": countsText } });
    assert.deepEqual(Object.keys(written), ["featured.json"], JSON.stringify(opts));
    assert.equal(logs.warn.length, 1);
    assert.match(logs.warn[0], /site\.json could not be fetched/);
  }
});

test("sync writes nothing at all when the stats feed is malformed", async () => {
  const partial = {};
  await assert.rejects(runSync({ siteBody: site({ ...counts, projects: "29" }), files: { "featured.json": "old\n" }, written: partial }), /stats\.projects/);
  assert.deepEqual(partial, {}, "the featured project was written although the stats feed was bad");
  // And an unchanged feed writes nothing either.
  const { written } = await runSync({ siteBody: site(counts), files: { "featured.json": featuredText, "stats.json": countsText } });
  assert.deepEqual(written, {});
});

test("sync treats a CRLF checkout (Windows, core.autocrlf) of an unchanged file as up to date", async () => {
  const crlf = (s) => s.replaceAll("\n", "\r\n");
  const { written, result } = await runSync({ check: true, siteBody: site(counts), files: { "featured.json": crlf(featuredText), "stats.json": crlf(countsText) } });
  assert.deepEqual(written, {});
  assert.deepEqual(result.outOfDate, []);
});

test("sync --check reports either file out of date and writes nothing", async () => {
  const stale = await runSync({ check: true, siteBody: site({ ...counts, projects: 30 }), files: { "featured.json": featuredText, "stats.json": countsText } });
  assert.deepEqual(stale.written, {});
  assert.deepEqual(stale.result.outOfDate, ["stats.json"]);
  const fresh = await runSync({ check: true, siteBody: site(counts), files: { "featured.json": featuredText, "stats.json": countsText } });
  assert.deepEqual(fresh.result.outOfDate, []);
});
