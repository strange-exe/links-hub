import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { replyTime } from "../lib/profile";
import { proofLine } from "../lib/proof";

const viewports = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
];

// Load, THEN emulate, THEN reload, then prove the emulation is really active (lessons.md 2026-10-12).
async function openIn(page: Page, opts: { colorScheme?: "light" | "dark"; reducedMotion?: "reduce" | "no-preference" }) {
  await page.goto("/");
  await page.emulateMedia(opts);
  await page.reload();
  if (opts.colorScheme) {
    const dark = await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches);
    expect(dark, `color scheme emulation not applied (${opts.colorScheme})`).toBe(opts.colorScheme === "dark");
  }
  if (opts.reducedMotion === "reduce") {
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
  }
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) => errors.push(`failed: ${r.url()} ${r.failure()?.errorText}`));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
  });
  return errors;
}

const ROLES = [
  "Building AI tools and intelligent systems.",
  "Orchestrating data workflows and APIs.",
  "Deploying full-stack applications.",
  "Exploring applied Machine Learning.",
];
const RESULT = /^Loss went from \d\.\d\d to \d\.\d{3} in 160 steps, and it now labels \d{1,2} of 24 samples correctly\.$/;

const resume = (page: Page) => page.getByRole("link", { name: "View resume" });
// The roles' Pause control names the action it will take: "Pause rotating roles", then "Resume rotating roles".
const motionBtn = (page: Page) => page.getByRole("button", { name: /^(Pause|Resume) rotating roles$/ });
const cycle = (page: Page) => page.locator(".cycle");
const figure = (page: Page) => page.getByTestId("figure");
const field = (page: Page) => page.getByTestId("field");
const result = (page: Page) => figure(page).locator(".result");
const themeBtn = (page: Page) => page.locator(".foot").getByRole("button", { name: /^Theme: (system|light|dark)$/ });
// The page's buttons that only work with JavaScript (besides the roles' Pause).
const SCRIPTED_TOOLS = ["Copy email", "Retrain", /^Theme: /, "QR code", /^Commands/];
// Hydration marker: the figure records its run from an effect.
const hydrated = (page: Page) => expect(figure(page)).toHaveAttribute("data-state", /training|done/, { timeout: 8_000 });
const trained = (page: Page) => expect(figure(page)).toHaveAttribute("data-state", "done", { timeout: 10_000 });

/** Steps the footer's Theme button (System, Light, Dark) until it shows `mode`. */
async function chooseTheme(page: Page, mode: "system" | "light" | "dark") {
  for (let i = 0; i < 3 && (await themeBtn(page).textContent()) !== `Theme: ${mode}`; i++) await themeBtn(page).click();
  await expect(themeBtn(page)).toHaveText(`Theme: ${mode}`);
}

/** Counts requestAnimationFrame calls from the first moment of each load. */
const countFrames = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __raf: number };
    w.__raf = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => {
      w.__raf++;
      return raf(cb);
    };
  });
const frames = (page: Page) => page.evaluate(() => (window as unknown as { __raf: number }).__raf);

// ---------- first viewport, layout, errors ----------

for (const vp of viewports)
  for (const scheme of ["light", "dark"] as const) {
    test(`home ${vp.name} ${scheme}: primary actions above the fold, no overflow, no errors`, async ({ page }, info) => {
      const errors = collectErrors(page);
      await page.setViewportSize(vp);
      await openIn(page, { colorScheme: scheme });
      await expect(page.getByRole("heading", { level: 1, name: "Abhinesh Gangwar" })).toBeVisible();
      for (const action of [resume(page), page.getByRole("link", { name: "Email", exact: true }), page.getByRole("button", { name: "Copy email" })])
        await expect(action).toBeInViewport({ ratio: 1 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      expect(overflow).toBe(false);
      await trained(page);
      if (info.project.name === "chromium") {
        await page.screenshot({ path: `e2e/shots/home-${vp.name}-${scheme}.png`, fullPage: true, animations: "disabled" });
      }
      expect(errors).toEqual([]);
    });
  }

test("no horizontal scroll at 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await hydrated(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
});

for (const scheme of ["light", "dark"] as const) {
  test(`a11y (axe) + hierarchy shots ${scheme}`, async ({ page }, info) => {
    await openIn(page, { colorScheme: scheme, reducedMotion: "reduce" });
    await trained(page);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    if (info.project.name !== "chromium") return;
    for (const [name, filter] of [
      ["gray", "grayscale(1)"],
      ["blur", "blur(6px)"],
    ] as const) {
      const tag = await page.addStyleTag({ content: `html{filter:${filter}}` });
      await page.screenshot({ path: `e2e/shots/home-${scheme}-${name}.png`, animations: "disabled" });
      await tag.evaluate((el) => (el as Element).remove());
    }
  });

  test(`token contrast passes AA ${scheme}`, async ({ page }) => {
    await openIn(page, { colorScheme: scheme });
    const results = await page.evaluate(() => {
      const probe = document.createElement("span");
      document.body.append(probe);
      const rgb = (token: string) => {
        probe.style.color = token === "--ink" ? "rgb(var(--ink))" : `var(${token})`;
        return getComputedStyle(probe).color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
      };
      const lum = (c: number[]) =>
        c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
      const ratio = (a: string, b: string) => {
        const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((p, q) => q - p);
        return (x + 0.05) / (y + 0.05);
      };
      const pairs: [string, string, number][] = [
        ["--text", "--bg", 4.5],
        ["--muted", "--bg", 4.5], // status, labels, handles, captions, every quiet tool
        ["--accent", "--bg", 4.5], // project links, hovered rows
        ["--on-cta", "--cta", 4.5], // View resume, skip link, the viewer's Download
        ["--on-accent", "--accent", 4.5], // selected text
        ["--text", "--tint", 4.5], // the selected command
        ["--muted", "--tint", 4.5], // its detail
        ["--border", "--bg", 3], // Email's edge, toast and dialog edges
        ["--cta", "--bg", 3], // View resume's edge
        ["--focus", "--bg", 3],
        ["--focus", "--tint", 3],
        ["--accent", "--tint", 3], // the selected command's outline
        ["--mark", "--bg", 3], // AG monogram, a named graphic
        ["--ink", "--bg", 3], // the figure's node rings and negative weights
      ];
      const out = pairs.map(([f, b, min]) => ({ pair: `${f} on ${b}`, ratio: +ratio(f, b).toFixed(2), min }));
      probe.remove();
      return out;
    });
    for (const r of results) expect(r.ratio, r.pair).toBeGreaterThanOrEqual(r.min);
  });
}

// lessons.md 2026-10-12 (Setu): no console error or axe rule catches a missing favicon. Fetch and check bytes.
test("favicon and apple-touch-icon exist and match their declared format", async ({ page, request }) => {
  // Reduced motion: the declared icons stay as served (the animated tab icon switches them off and swaps in frames).
  await openIn(page, { reducedMotion: "reduce" });
  await expect(page.locator("html")).toHaveAttribute("data-tab-icon", "off");
  const icons = await page.$$eval('link[rel~="icon"], link[rel="apple-touch-icon"]', (els) =>
    els.map((e) => ({ rel: e.getAttribute("rel"), href: (e as HTMLLinkElement).href, type: e.getAttribute("type") })),
  );
  expect(icons.some((i) => i.rel?.split(" ").includes("icon")), "no <link rel=icon>").toBe(true);
  expect(icons.some((i) => i.rel === "apple-touch-icon"), "no apple-touch-icon").toBe(true);
  for (const icon of icons) {
    const res = await request.get(icon.href);
    expect(res.status(), icon.href).toBe(200);
    const b = await res.body();
    const isPng = b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const isIco = b.subarray(0, 4).equals(Buffer.from([0x00, 0x00, 0x01, 0x00]));
    const isSvg = b.subarray(0, 512).toString("utf8").includes("<svg");
    const declared = icon.type ?? "image/png";
    const ok = declared.includes("svg") ? isSvg : declared.includes("icon") ? isIco || isPng : isPng;
    expect(ok, `${icon.href}: bytes don't match ${declared}`).toBe(true);
    if (icon.rel === "apple-touch-icon") expect(isPng, "apple-touch-icon must be a PNG").toBe(true);
  }
  const og = await page.locator('meta[property="og:image"]').getAttribute("content");
  const ogRes = await request.get(new URL(og!).pathname + new URL(og!).search);
  expect(ogRes.status()).toBe(200);
});

test("desktop: identity on the left, the figure beside it, primary actions and GitHub above the fold", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const id = (await page.locator(".identity").boundingBox())!;
  const fig = (await figure(page).boundingBox())!;
  expect(fig.x).toBeGreaterThan(id.x + id.width);
  expect(Math.abs(fig.y - id.y)).toBeLessThanOrEqual(1); // the figure's rule starts level with the mark
  await expect(resume(page)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("link", { name: /GitHub/ })).toBeInViewport();
});

// Phone order (the Converged spec): identity, the figure, the links, then the project. The DOM order is the same,
// so focus order matches what is seen; links still come before the project (F4).
test("phone: identity, figure, links, project, in DOM and on screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openIn(page, { reducedMotion: "reduce" });
  const order = await page.evaluate(() => {
    const sel = [".identity", ".fig", "#links", ".feat", ".foot"];
    const els = sel.map((s) => document.querySelector(s)!);
    return {
      dom: els.every((el, i) => i === 0 || (els[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0),
      tops: els.map((el) => el.getBoundingClientRect().top),
    };
  });
  expect(order.dom).toBe(true);
  expect([...order.tops].sort((a, b) => a - b)).toEqual(order.tops);
});

// F17: one item isn't a stack; the line shows only when there are two or more.
test("featured project shows the stack line only for two or more items", async ({ page }) => {
  const featured = JSON.parse(readFileSync(path.resolve("lib/featured.json"), "utf8")) as { stack: string[] };
  await page.goto("/");
  await expect(page.locator(".feat .feat-stack")).toHaveCount(featured.stack.length > 1 ? 1 : 0);
});

// R2: two link columns switch on the width of the column holding them (container query), and a handle too long for
// its row wraps under the name (.link flex-wrap), so no handle is clipped.
for (const width of [720, 768, 900, 1023, 1024, 1099, 1100, 1280, 1440])
  test(`link handles are never clipped at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openIn(page, { reducedMotion: "reduce" });
    const clipped = await page.locator(".handle").evaluateAll((els) =>
      els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent),
    );
    expect(clipped).toEqual([]);
  });

test("desktop keeps the two link lists side by side", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openIn(page, { reducedMotion: "reduce" });
  const [a, b] = await page.locator(".group").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
  expect(a).toBe(b);
});

// R1: the type scale is in rem, so the browser's font-size setting scales the text.
test("type follows the root font size (rem scale)", async ({ page }) => {
  await page.goto("/");
  const at = (rootPx: string) =>
    page.evaluate((px) => {
      document.documentElement.style.fontSize = px;
      const size = (s: string) => parseFloat(getComputedStyle(document.querySelector(s)!).fontSize);
      return [size("body"), size(".role"), size(".handle"), size(".feat h3"), size(".ctas .tool")];
    }, rootPx);
  expect(await at("")).toEqual([16, 18, 12, 22, 14]);
  expect(await at("20px")).toEqual([20, 22.5, 15, 27.5, 17.5]);
});

// With a larger browser font the status line wraps inside its column instead of running past the screen edge.
for (const [width, rootPx] of [[320, "20px"], [320, "24px"], [390, "32px"]] as const)
  test(`status and roles stay inside their column at ${width} px with a ${rootPx} root font`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openIn(page, { reducedMotion: "reduce" });
    await page.evaluate((px) => (document.documentElement.style.fontSize = px), rootPx);
    for (const sel of [".status", ".roles"]) {
      const fit = await page.locator(sel).evaluate((el) => {
        const own = el.getBoundingClientRect();
        const column = el.closest(".identity")!.getBoundingClientRect();
        return { right: own.right, columnRight: column.right, scroll: el.scrollWidth, client: el.clientWidth, view: innerWidth };
      });
      expect(fit.scroll, `${sel} content overflows`).toBeLessThanOrEqual(fit.client);
      expect(fit.right, `${sel} runs past its column`).toBeLessThanOrEqual(fit.columnRight + 0.5);
      expect(fit.right, `${sel} runs past the screen`).toBeLessThanOrEqual(fit.view);
    }
  });

// Review round 3 (E, P3): 200% text at 320-404 px scrolled sideways 68 px: the 80 px name ("Abhinesh" alone was 372 px
// in a 288 px column) and the figure's step counter (a 15ch minimum). The name scales down with its column instead of
// breaking inside a word, and the counter wraps under the figure label.
test("200% text at 320-404 px and 1024 px: no sideways scroll, and each word of the name stays whole", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  await hydrated(page);
  await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%"));
  const bad: string[] = [];
  for (const width of [320, 332, 344, 356, 368, 380, 392, 404, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const m = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      wide: [...document.querySelectorAll<HTMLElement>(".page *")]
        .filter((el) => el.getClientRects().length && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === "visible")
        .map((el) => `${el.tagName.toLowerCase()}.${el.className}`)
        .slice(0, 4),
      name: [...document.querySelectorAll<HTMLElement>(".name > span")].map((s) => {
        const range = document.createRange();
        range.selectNodeContents(s);
        return { lines: new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size, over: s.scrollWidth - s.clientWidth };
      }),
    }));
    if (m.overflow > 0) bad.push(`${width}px: scrolls ${m.overflow} px sideways (${m.wide.join(", ")})`);
    m.name.forEach((n, k) => (n.lines !== 1 || n.over > 0) && bad.push(`${width}px: name word ${k} on ${n.lines} lines, ${n.over} px over`));
  }
  expect(bad).toEqual([]);
});

// F18: short paragraphs avoid one-word last lines where the engine supports text-wrap: pretty.
test("role and project copy use text-wrap: pretty", async ({ page }) => {
  await page.goto("/");
  test.skip(!(await page.evaluate(() => CSS.supports("text-wrap", "pretty"))), "engine lacks text-wrap: pretty");
  for (const sel of [".role", ".feat p", ".fig figcaption p"]) {
    expect(await page.locator(sel).first().evaluate((el) => getComputedStyle(el).getPropertyValue("text-wrap-style")), sel).toBe("pretty");
  }
});

// Leftover (2026-12-04): the role sentence broke inside the university's name, "at Graphic / Era, Dehradun.", in
// Chromium and WebKit at 414 and 1024 px (text-wrap: pretty), WebKit at 360 px with 175% text, and every engine at
// 320 px with 200% text. "Graphic Era" is one name, so it never breaks across lines, at any width or text size.
test("the role sentence keeps Graphic Era on one line", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const bad: string[] = [];
  for (const [width, pct] of [[320, 200], [360, 175], [375, 150], [390, 100], [414, 100], [1024, 100], [1440, 100]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate((p) => document.documentElement.style.setProperty("font-size", `${p}%`), pct);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const m = await page.locator(".role").evaluate((p) => {
      const chars: { top: number; ch: string }[] = [];
      const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      for (let text = walk.nextNode(); text; text = walk.nextNode())
        for (let i = 0; i < text.textContent!.length; i++) {
          const r = document.createRange();
          r.setStart(text, i);
          r.setEnd(text, i + 1);
          const rect = [...r.getClientRects()].find((x) => x.width > 0);
          chars.push({ top: rect ? Math.round(rect.top) : -1, ch: text.textContent![i] });
        }
      const text = chars.map((c) => (/\s/.test(c.ch) ? " " : c.ch)).join("");
      const at = text.indexOf("Graphic Era");
      const lines: string[] = [];
      let top = NaN;
      for (const c of chars) {
        if (c.top === -1) continue;
        if (c.top !== top) lines.push("");
        top = c.top;
        lines[lines.length - 1] += c.ch;
      }
      return { at, first: chars[at]?.top, last: chars[at + "Graphic Era".length - 1]?.top, lines: lines.map((l) => l.trim()) };
    });
    if (m.at < 0) bad.push(`${width}px ${pct}%: "Graphic Era" not found`);
    else if (m.first !== m.last) bad.push(`${width}px ${pct}%: ${JSON.stringify(m.lines)}`);
  }
  expect(bad, "role sentence lines that split Graphic Era").toEqual([]);
});

// Review P3: at 1440 px the skills sentence ended with "apps." alone on its last line. It is balanced, so the last
// line always holds more than one word (text-wrap: balance, in every engine Playwright runs).
test("the skills sentence never ends with one word alone", async ({ page }) => {
  for (const width of [1440, 1024, 390, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const last = await page.locator(".skills").evaluate((p) => {
      // React renders the sentence as several text nodes ("apps" and "." apart): measure it character by character,
      // then split the last line's own text into words.
      const chars: { top: number; ch: string }[] = [];
      const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      for (let text = walk.nextNode(); text; text = walk.nextNode()) {
        for (let i = 0; i < text.textContent!.length; i++) {
          const r = document.createRange();
          r.setStart(text, i);
          r.setEnd(text, i + 1);
          const rect = r.getClientRects()[0];
          chars.push({ top: rect ? Math.round(rect.top) : -1, ch: text.textContent![i] });
        }
      }
      const bottom = Math.max(...chars.map((c) => c.top));
      return chars.filter((c) => c.top === bottom).map((c) => c.ch).join("").trim().split(/\s+/);
    });
    expect(last.length, `last line at ${width} px: ${last.join(" ")}`).toBeGreaterThanOrEqual(2);
  }
});

test("every profile link shows its name and handle, monogram has a name", async ({ page }) => {
  await page.goto("/");
  const links = page.locator("#links a.link");
  await expect(links).toHaveCount(6);
  await expect(page.getByRole("link", { name: /LeetCode/ })).toHaveAttribute("href", "https://leetcode.com/u/Abhinesh-exe/");
  for (const link of await links.all()) {
    await expect(link.locator(".lname")).not.toBeEmpty();
    await expect(link.locator(".handle")).not.toBeEmpty();
  }
  await expect(page.getByRole("img", { name: "AG monogram" })).toBeVisible();
});

test("skills are one sentence of real text under the project (the marquee is gone)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".skills")).toHaveText(
    "Abhinesh works with Python, JavaScript, Node.js, FastAPI, PostgreSQL, applied NLP, API backends and full-stack web apps.",
  );
  await expect(page.getByRole("complementary")).toHaveCount(0);
});

test("status: plain text, immediately", async ({ page }) => {
  await openIn(page, { reducedMotion: "no-preference" });
  await expect(page.locator(".status")).toHaveText("Open to SWE or ML internships");
});

// L1 (2026-12-07): one muted proof sentence under the status line, built from lib/stats.json (the portfolio's
// site.json "stats", copied by scripts/sync-portfolio.mjs) through the page's own wording (lib/proof.ts), so the test
// never types a number. Missing or malformed stats render nothing.
const proof = proofLine(JSON.parse(readFileSync(path.resolve("lib/stats.json"), "utf8")));
const proofParts = proof ? [proof.projects, proof.merged].filter((p) => p !== null) : [];

test("proof sentence: real counts under the status line, linking to the portfolio's sections", async ({ page }) => {
  await openIn(page, { reducedMotion: "reduce" });
  if (!proof) {
    await expect(page.locator(".proof")).toHaveCount(0);
    return;
  }
  const line = page.locator(".proof");
  await expect(line).toHaveText(proofParts.map((p) => `${p.text}.`).join(" "));
  for (const part of proofParts) await expect(line.getByRole("link", { name: part.text, exact: true })).toHaveAttribute("href", part.href);
  await expect(line.locator("a")).toHaveCount(proofParts.length);
  // Between the status and the actions, in the DOM (so in focus order) and on screen.
  const order = await line.evaluate((el) => ({
    prev: el.previousElementSibling?.className,
    next: el.nextElementSibling?.className,
    tops: [el.previousElementSibling!, el, el.nextElementSibling!].map((e) => e.getBoundingClientRect().top),
  }));
  expect(order.prev).toBe("status");
  expect(order.next).toBe("ctas");
  expect([...order.tops].sort((a, b) => a - b)).toEqual(order.tops);
  // Muted like the status, and the links carry an underline, not only a colour (WCAG 1.4.1).
  const look = await line.evaluate((el) => {
    const status = getComputedStyle(document.querySelector(".status")!);
    return {
      color: getComputedStyle(el).color,
      statusColor: status.color,
      links: [...el.querySelectorAll("a")].map((a) => ({ color: getComputedStyle(a).color, underline: getComputedStyle(a).textDecorationLine })),
    };
  });
  expect(look.color).toBe(look.statusColor);
  for (const l of look.links) {
    expect(l.color).toBe(look.statusColor);
    expect(l.underline).toContain("underline");
  }
});

test("proof sentence is static HTML: there without JavaScript", async ({ browser, request }) => {
  test.skip(!proof, "lib/stats.json holds no stats, so the page renders no sentence");
  const html = await (await request.get("/")).text();
  for (const part of proofParts) expect(html).toContain(`href="${part.href}"`);
  const noJs = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const page = await noJs.newPage();
  await page.goto("/");
  await expect(page.locator(".proof")).toBeVisible();
  await expect(page.locator(".proof")).toHaveText(proofParts.map((p) => `${p.text}.`).join(" "));
  await noJs.close();
});

test("keyboard: the proof links take focus after Pause and before View resume, with a visible ring", async ({ page }, info) => {
  test.skip(info.project.name === "webkit", "Safari's default Tab order skips links");
  test.skip(!proof, "lib/stats.json holds no stats, so the page renders no sentence");
  await page.goto("/");
  await hydrated(page);
  const order: string[] = [];
  for (let i = 0; i < 8 && order.at(-1) !== "View resume"; i++) {
    await page.keyboard.press("Tab");
    order.push(await page.evaluate(() => document.activeElement?.textContent?.trim() ?? ""));
    if (order.at(-1) === proofParts[0].text) {
      const ring = await page.evaluate(() => {
        const s = getComputedStyle(document.activeElement!);
        return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
      });
      expect(ring.style).toBe("solid");
      expect(ring.width).toBeGreaterThanOrEqual(2);
    }
  }
  const at = (name: string) => order.indexOf(name);
  const pause = "Pause rotating roles"; // its text plus the screen-reader suffix
  expect(at(pause), order.join(" | ")).toBeGreaterThan(-1);
  for (const part of proofParts) expect(at(part.text), order.join(" | ")).toBeGreaterThan(at(pause));
  expect(at("View resume")).toBeGreaterThan(at(proofParts.at(-1)!.text));
});

// B3 (2026-12-10): one muted line on reply time, right under View resume, Email and Copy email (owner: "something
// like typically answers with in a day"). The wording comes from lib/profile.ts, never typed here.
for (const vp of viewports)
  test(`reply time ${vp.name}: under the contact actions, muted 12 px mono, actions still in the first viewport`, async ({ page }) => {
    await page.setViewportSize(vp);
    await openIn(page, { reducedMotion: "reduce" });
    await hydrated(page);
    const line = page.locator(".reply");
    await expect(line).toHaveText(replyTime);
    // After the actions in the DOM (so in reading order) and below them on screen: it never moves them.
    const place = await line.evaluate((el) => ({
      prev: el.previousElementSibling?.className,
      gap: el.getBoundingClientRect().top - el.previousElementSibling!.getBoundingClientRect().bottom,
      tag: el.tagName,
    }));
    expect(place.prev).toBe("ctas");
    expect(place.tag).toBe("P");
    expect(place.gap).toBeGreaterThanOrEqual(0);
    for (const action of [resume(page), page.getByRole("link", { name: "Email", exact: true }), page.getByRole("button", { name: "Copy email" })])
      await expect(action).toBeInViewport({ ratio: 1 });
    await expect(line).toBeInViewport({ ratio: 1 });
    // On the type scale (12 px) in the code font, muted like the status line: plain text, not a control.
    const look = await line.evaluate((el) => {
      const s = getComputedStyle(el);
      const status = getComputedStyle(document.querySelector(".status")!);
      return { size: s.fontSize, family: s.fontFamily, color: s.color, statusColor: status.color, statusFamily: status.fontFamily };
    });
    expect(look.size).toBe("12px");
    expect(look.family).toBe(look.statusFamily);
    expect(look.color).toBe(look.statusColor);
    await expect(line.locator("a, button")).toHaveCount(0);
  });

test("reply time is static HTML: there without JavaScript", async ({ browser, request }) => {
  expect(await (await request.get("/")).text()).toContain(replyTime);
  const noJs = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const page = await noJs.newPage();
  await page.goto("/");
  await expect(page.locator(".reply")).toHaveText(replyTime);
  await expect(page.locator(".reply")).toBeInViewport({ ratio: 1 });
  await noJs.close();
});

test("link rows take the accent on hover (name and handle)", async ({ page }) => {
  await openIn(page, { colorScheme: "dark", reducedMotion: "reduce" });
  const link = page.getByRole("link", { name: /GitHub/ });
  await link.hover();
  await expect.poll(() => link.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(134, 162, 255)");
  await expect.poll(() => link.locator(".handle").evaluate((el) => getComputedStyle(el).color)).toBe("rgb(134, 162, 255)");
  await page.mouse.move(0, 0);
  await expect.poll(() => link.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(242, 243, 245)");
});

test("type uses one scale: at most six distinct font sizes on the page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const sizes = await page.evaluate(() => {
    const set = new Set<string>();
    for (const el of document.querySelectorAll("body *")) {
      const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
      if (own && el.getClientRects().length) set.add(getComputedStyle(el).fontSize);
    }
    return [...set].map(parseFloat).sort((a, b) => a - b);
  });
  expect(sizes.length, `sizes: ${sizes.join(", ")}`).toBeLessThanOrEqual(6);
  for (const s of sizes) expect([12, 14, 16, 18, 22, 80], `unexpected ${s}px`).toContain(s);
});

test("content: https links, valid Person JSON-LD, decorative canvases hidden from AT", async ({ page }) => {
  await page.goto("/");
  const hrefs = await page.locator("a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
  for (const h of hrefs) expect(h, h).toMatch(/^(https:\/\/|mailto:|#|\/resume\/$)/);
  await expect(resume(page)).toHaveAttribute("href", "/resume/");
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  expect(ld["@type"]).toBe("Person");
  expect(ld.sameAs).toHaveLength(6);
  // The portfolio moved to its own subdomain; the apex abhinesh.codes is now a separate hub, so nothing links there.
  const PORTFOLIO = "https://portfolio.abhinesh.codes";
  expect(ld.sameAs).toContain(PORTFOLIO);
  const pf = page.locator("#links a.link").filter({ hasText: "Portfolio" });
  await expect(pf).toHaveAttribute("href", PORTFOLIO);
  await expect(pf.locator(".handle")).toHaveText("portfolio.abhinesh.codes");
  const more = page.locator(".foot .fine a");
  await expect(more).toHaveAttribute("href", PORTFOLIO);
  await expect(more).toHaveText("portfolio.abhinesh.codes");
  for (const h of hrefs) expect(h, h).not.toMatch(/^https:\/\/abhinesh\.codes(\/|$)/);
  await expect(field(page)).toHaveAttribute("aria-hidden", "true");
});

// ---------- motion: what is left, and what is gone ----------

test("hero content is fully visible immediately: the entrance moves, never fades or clips", async ({ page }) => {
  // Regression: a cold browser start stalled the animation clock 1-3 s, and opacity-0 entrances left the page
  // blank. Every entrance may only move: no opacity in any CSS animation, and the name is never masked.
  await openIn(page, { reducedMotion: "no-preference" });
  for (const sel of [".name", ".role", ".status", ".btn.primary"]) {
    expect(await page.locator(sel).evaluate((el) => getComputedStyle(el).opacity), sel).toBe("1");
  }
  const fades = await page.evaluate(() =>
    document.getAnimations()
      .filter((a) => a instanceof CSSAnimation && (a.effect as KeyframeEffect).getKeyframes().some((k) => "opacity" in k))
      .map((a) => (a as CSSAnimation).animationName),
  );
  expect(fades).toEqual([]);
  expect(await page.locator(".name").evaluate((el) => getComputedStyle(el).overflow)).toBe("visible");
});

// The Converged spec removed every perpetual loop (network background, monogram, ping, typed bar, caret, conic
// borders, marquee). The owner brought the monogram's draw loop back (2026-12-05); it and the roles line both stop
// under Pause. Everything else stays removed.
test("no perpetual animation but the monogram's, and the other removed loops stay removed", async ({ page }) => {
  await openIn(page, { reducedMotion: "no-preference" });
  await hydrated(page);
  const infinite = await page.evaluate(() =>
    document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).map((a) => (a as CSSAnimation).animationName),
  );
  expect([...new Set(infinite)]).toEqual(["ag-loop"]);
  for (const gone of [".ticker", ".cmd .typed", ".caret", ".dot", ".tilt", ".magnet"]) await expect(page.locator(gone)).toHaveCount(0);
  const css = readFileSync(path.resolve("app/globals.css"), "utf8");
  expect(css).not.toContain("conic-gradient");
  expect(css).not.toMatch(/@keyframes (orbit|ticker|ping|caret)\b/);
});

// ---------- monogram draw loop (restored 2026-12-05 from 2593846^, same tests) ----------

// Records whether the monogram's loop class was ever added, from the first moment of each load.
async function watchDraw(page: Page, stallClock = false) {
  await page.addInitScript((stall) => {
    const w = window as unknown as { __drew: boolean };
    w.__drew = false;
    // Cold-start stall. On the prototype: after a reload WebKit swaps in a new document.timeline object after init
    // scripts run, so an override on the instance was silently lost there.
    if (stall) Object.defineProperty(DocumentTimeline.prototype, "currentTime", { get: () => 0, configurable: true });
    new MutationObserver((records) => {
      if (records.some((r) => (r.target as Element).classList?.contains("looping"))) w.__drew = true;
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
  }, stallClock);
}
const drew = (page: Page) => page.evaluate(() => (window as unknown as { __drew: boolean }).__drew);
// Wait on the component's recorded decision, never on time or frame counts: headless Chromium can go 800 ms+
// without a frame, and WebKit can run several frames before hydration, so timed waits passed vacuously.
const markEl = (page: Page) => page.locator(".mark[data-draw]");
const strokes = (page: Page) =>
  page.locator(".mark .strokes path").evaluateAll((ps) =>
    ps.map((p) => ({ anim: getComputedStyle(p).animationName, dash: getComputedStyle(p).strokeDasharray })),
  );
const STATIC = [{ anim: "none", dash: "none" }, { anim: "none", dash: "none" }];
// Seeks every loop animation to time t (ms) and returns each stroke's dash offset there.
const offsetsAt = (page: Page, t: number) =>
  page.evaluate((t) => {
    const paths = [...document.querySelectorAll(".mark .strokes path")];
    for (const a of document.getAnimations()) {
      if ((a as CSSAnimation).animationName !== "ag-loop") continue;
      a.pause();
      a.currentTime = t;
    }
    return paths.map((p) => parseFloat(getComputedStyle(p).strokeDashoffset));
  }, t);

test("monogram loops: both letters draw together, hold fully drawn, erase, repeat", async ({ page }) => {
  await watchDraw(page);
  await openIn(page, { reducedMotion: "no-preference" });
  await expect(markEl(page)).toHaveAttribute("data-draw", "looping", { timeout: 8_000 });
  expect(await strokes(page)).toEqual([{ anim: "ag-loop", dash: "140px" }, { anim: "ag-loop", dash: "160px" }]);
  const timing = await page.evaluate(() =>
    document.getAnimations().filter((a) => (a as CSSAnimation).animationName === "ag-loop")
      .map((a) => a.effect!.getComputedTiming().iterations),
  );
  expect(timing).toEqual([Infinity, Infinity]);
  expect(await offsetsAt(page, 150)).toEqual([140, 160]); // start: hidden
  expect(await offsetsAt(page, 150 + 3_000)).toEqual([0, 0]); // hold: fully drawn
  expect(await offsetsAt(page, 150 + 6_800)).toEqual([-140, -160]); // after the erase: hidden
  expect(await offsetsAt(page, 150 + 7_000 + 3_000)).toEqual([0, 0]); // second cycle: drawn again
});

test("monogram stays fully drawn when the animation clock is stalled (cold start)", async ({ page }) => {
  await watchDraw(page, true);
  await openIn(page, { reducedMotion: "no-preference" });
  await expect(markEl(page)).toHaveAttribute("data-draw", "skip-clock", { timeout: 8_000 });
  expect(await drew(page)).toBe(false);
  expect(await strokes(page)).toEqual(STATIC);
});

test("monogram: reduced motion keeps it fully drawn", async ({ page }) => {
  await watchDraw(page);
  await openIn(page, { reducedMotion: "reduce" });
  await expect(markEl(page)).toHaveAttribute("data-draw", "skip-motion", { timeout: 8_000 });
  expect(await drew(page)).toBe(false);
  expect(await strokes(page)).toEqual(STATIC);
});

test("Pause stops the monogram loop fully drawn, and resuming restarts it", async ({ page }) => {
  await openIn(page, { reducedMotion: "no-preference" });
  await hydrated(page);
  await expect(markEl(page)).toHaveAttribute("data-draw", "looping", { timeout: 8_000 });
  await motionBtn(page).click();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "paused");
  expect(await strokes(page)).toEqual(STATIC);
  await page.reload(); // paused from the first frame
  await hydrated(page);
  await expect(page.locator("html")).toHaveAttribute("data-motion", "paused");
  await expect(markEl(page)).toHaveAttribute("data-draw", "looping", { timeout: 8_000 });
  expect(await strokes(page)).toEqual(STATIC);
  await motionBtn(page).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-motion", /.*/);
  expect((await strokes(page)).map((s) => s.anim)).toEqual(["ag-loop", "ag-loop"]);
});

// F15: content never waits on an entrance. On a cold start the animation clock can stall; the page then settles the
// entrance (data-entrance="settled") so, even with every animation frozen at t=0, everything sits where it rests.
test("stalled clock: the entrance settles, so the name and the page sit in place at t=0", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() =>
    Object.defineProperty(DocumentTimeline.prototype, "currentTime", { get: () => 0, configurable: true }),
  );
  await openIn(page, { reducedMotion: "no-preference" });
  await expect(page.locator("html")).toHaveAttribute("data-entrance", "settled", { timeout: 8_000 });
  const SEL = ".identity, .fig, .group, .links li, .name > span, .role, .status";
  const rects = () =>
    page.evaluate((sel) => [...document.querySelectorAll(sel)].map((el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.left * 2) / 2, Math.round(r.top * 2) / 2];
    }), SEL);
  await page.evaluate(() => {
    for (const a of document.getAnimations()) {
      if (!(a instanceof CSSAnimation)) continue;
      a.pause();
      a.currentTime = 0;
    }
  });
  const frozen = await rects();
  for (const sel of [".identity", ".group", ".feat", ".role"]) await expect(page.locator(sel).first()).toBeVisible();
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; }" });
  expect(frozen).toEqual(await rects());
});

test("reduced motion: nothing animates, the roles hold still and their Pause is hidden, the figure is trained at once", async ({ page }) => {
  await countFrames(page);
  await openIn(page, { reducedMotion: "reduce" });
  expect(await page.locator(".name > span").first().evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  expect(await page.locator(".slots > span").first().evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");
  await trained(page);
  await expect(result(page)).toHaveText(RESULT);
  await expect(figure(page).locator(".fig-step")).toHaveText("step 160 of 160");
  await expect(cycle(page)).toHaveAttribute("data-state", "still");
  await expect(motionBtn(page)).toBeHidden();
  // No animation frames after the end state is drawn.
  const before = await frames(page);
  await page.waitForTimeout(1_000);
  expect(await frames(page)).toBe(before);
  await expect(cycle(page)).toHaveAttribute("data-index", "0");
  await expect(resume(page)).toBeVisible();
});

// ---------- rotating roles and their Pause (owner request, 2026-12-03) ----------

test("roles: every phrase is real text read once, the visible line changes, and its box never moves", async ({ page }) => {
  await openIn(page, { reducedMotion: "no-preference" });
  await hydrated(page);
  await expect(cycle(page).locator(".sr-only")).toHaveText(ROLES.join(" "));
  await expect(cycle(page).locator(".slots")).toHaveAttribute("aria-hidden", "true");
  const shown = () => cycle(page).locator('[data-slot="on"]').textContent();
  expect(await shown()).toBe(ROLES[0]);
  const box = (await page.locator(".roles").boundingBox())!;
  await expect(cycle(page)).toHaveAttribute("data-index", "1", { timeout: 6_000 });
  expect(await shown()).toBe(ROLES[1]);
  const after = (await page.locator(".roles").boundingBox())!;
  expect(after).toEqual(box);
});

test("roles Pause: a quiet tool by the line, names its action, stops the line, and the choice persists", async ({ page }) => {
  await openIn(page, { reducedMotion: "no-preference" });
  await hydrated(page);
  const btn = motionBtn(page);
  await expect(btn).toHaveAccessibleName("Pause rotating roles");
  await expect(btn).toHaveText("Pause rotating roles"); // visible "Pause", plus screen-reader text
  await expect(btn).not.toHaveAttribute("aria-pressed", /.*/); // the label names the action (F7)
  // Blended: the same quiet tool style as Copy email and Retrain, on the roles' line, a 24 px+ target.
  const style = (sel: string) =>
    page.locator(sel).first().evaluate((el) => {
      const cs = getComputedStyle(el);
      return [cs.fontFamily, cs.fontSize, cs.color, cs.textDecorationLine].join("|");
    });
  expect(await style(".roles .tool")).toBe(await style(".ctas .tool"));
  const b = (await btn.boundingBox())!;
  const line = (await page.locator(".roles").boundingBox())!;
  const lh = await cycle(page).evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
  expect(b.height).toBeGreaterThanOrEqual(24);
  // On the phrase's first line: its box is centred on that line (it may overhang the line by a few pixels, since its
  // margins keep it out of the row's height), and the roles box is a whole number of lines.
  expect(b.y + b.height / 2).toBeGreaterThanOrEqual(line.y);
  expect(b.y + b.height / 2).toBeLessThanOrEqual(line.y + lh);
  expect(line.height / lh).toBeCloseTo(Math.round(line.height / lh), 2);
  await btn.click();
  await expect(btn).toHaveAccessibleName("Resume rotating roles");
  await expect(btn).toHaveAttribute("data-state", "paused");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "paused");
  await expect(cycle(page)).toHaveAttribute("data-state", "still");
  const held = await cycle(page).getAttribute("data-index");
  await page.waitForTimeout(3_600); // longer than one phrase's turn
  await expect(cycle(page)).toHaveAttribute("data-index", held!);
  await page.reload();
  await hydrated(page);
  await expect(motionBtn(page)).toHaveAccessibleName("Resume rotating roles");
  await expect(cycle(page)).toHaveAttribute("data-state", "still");
  await motionBtn(page).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-motion", /.*/);
  await expect(cycle(page)).toHaveAttribute("data-state", "running");
});

// Review P2: below 390 px the longest phrase wrapped and the line kept its two-line height, so a one-line phrase left
// an empty line and Pause sat under it, away from the text. Pause must stay attached to whichever phrase shows, and
// every phrase must fill the same lines (no hole, no layout shift when it changes).
// Review 2: a fixed 21rem switch had 0.3rem of slack, so WebKit's fallback font at 368 px wrapped the first phrase
// alone. The layout must hold for any font, so the same check runs with the web fonts blocked, 320 to 414 px.
for (const fonts of ["web", "blocked"] as const)
  for (const width of [320, 360, 368, 375, 390, 414])
  test(`roles at ${width} px (${fonts} fonts): every phrase fills the same lines and Pause stays attached to it`, async ({ page }) => {
    if (fonts === "blocked") await page.route("**/*.woff2", (r) => r.abort());
    await page.setViewportSize({ width, height: 800 });
    await openIn(page, { reducedMotion: "no-preference" });
    await hydrated(page);
    await page.evaluate(() => document.fonts.ready);
    if (fonts === "blocked")
      // next/font's "... Fallback" faces are local() metric overrides and do load; the web fonts must not.
      expect(
        await page.evaluate(() => [...document.fonts].filter((f) => !/Fallback/.test(f.family) && f.status === "loaded").map((f) => f.family)),
        "web fonts loaded",
      ).toEqual([]);
    const measure = () =>
      page.evaluate(() => {
        const pause = document.querySelector(".roles .tool")!.getBoundingClientRect();
        const slots = [...document.querySelectorAll<HTMLElement>(".slots > span")].map((s) => {
          const range = document.createRange();
          range.selectNodeContents(s);
          const rects = [...range.getClientRects()].filter((r) => r.width > 0);
          const tops = new Set(rects.map((r) => Math.round(r.top)));
          return { lines: tops.size, top: Math.min(...rects.map((r) => r.top)), bottom: Math.max(...rects.map((r) => r.bottom)) };
        });
        const lh = parseFloat(getComputedStyle(document.querySelector(".cycle")!).lineHeight);
        return { pause: { top: pause.top, bottom: pause.bottom }, slots, lines: document.querySelector(".roles")!.getBoundingClientRect().height / lh };
      });
    // The layout may settle a frame after the fonts do.
    await expect.poll(async () => (await measure()).slots.map((s) => s.lines).join("/"), { timeout: 3_000 }).toMatch(/^(\d+)(\/\1)*$/);
    const m = await measure();
    const lines = m.slots.map((s) => s.lines);
    expect(new Set(lines).size, `line counts per phrase: ${lines}`).toBe(1);
    // Round 2 (Firefox): Pause's box reached a pixel past the phrase, so the box was 54 or 55 px by font. Whole lines only.
    expect(m.lines, "the roles box in phrase lines").toBeCloseTo(lines[0], 2);
    for (const [k, s] of m.slots.entries()) {
      // Beside the phrase (overlapping its lines) or directly under its last line, never a line further down.
      expect(m.pause.top, `Pause vs phrase ${k}`).toBeLessThanOrEqual(s.bottom + 8);
      expect(m.pause.bottom, `Pause vs phrase ${k}`).toBeGreaterThanOrEqual(s.top);
    }
  });

/** Two frames and a beat: ResizeObserver callbacks and the layout they cause have landed. */
const settle = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30)))));

/**
 * The roles' layout: each phrase's lines, the shared box, Pause, and any text running under Pause. Measured where each
 * phrase rests when it is the one showing: the waiting and leaving phrases are invisible and offset 0.35em for their
 * transitions, so their translate is switched off while measuring (it reported every hidden phrase 13 px lower).
 */
const rolesLayout = (page: Page) =>
  page.evaluate(() => {
    const rest = document.createElement("style");
    rest.textContent = ".slots > span { translate: none !important; transition: none !important; }";
    document.head.append(rest);
    const box = document.querySelector(".slots")!.getBoundingClientRect();
    const pause = document.querySelector(".roles .tool")!.getBoundingClientRect();
    const lh = parseFloat(getComputedStyle(document.querySelector(".cycle")!).lineHeight);
    const phrases = [...document.querySelectorAll(".slots > span")].map((s) => {
      const range = document.createRange();
      range.selectNodeContents(s);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0);
      const under = rects.filter((r) => r.right > pause.left + 0.5 && r.left < pause.right - 0.5 && r.bottom > pause.top + 0.5 && r.top < pause.bottom - 0.5);
      return {
        lines: new Set(rects.map((r) => Math.round(r.top))).size,
        // Space between the box's edges and the phrase's first and last lines (less than half a line = none).
        above: Math.min(...rects.map((r) => r.top)) - box.top,
        below: box.bottom - Math.max(...rects.map((r) => r.bottom)),
        underPause: Math.max(0, ...under.map((r) => Math.round(Math.min(r.right, pause.right) - pause.left))),
      };
    });
    rest.remove();
    return { lh, box: { top: box.top, bottom: box.bottom }, pause: { top: pause.top, bottom: pause.bottom }, phrases };
  });

// Review round 3 (A, P2): with Pause always beside the text, 175-200% text on 320-382 px phones ran "Orchestrating"
// 38-64 px under Pause. (B, P3): at 150-200% text the phrases can't share one line count, so a short phrase sat over an
// empty line, between it and Pause. Pause must never cover a phrase (it moves below when the text column gets narrow,
// a rem container query), and whichever phrase shows must sit directly on Pause: beside it with every phrase filling
// the same lines, or above it with the spare line (if any) above the phrase, never between the phrase and Pause.
for (const fonts of ["web", "blocked"] as const)
  test(`roles at 100-200% text, 320-416 px (${fonts} fonts): Pause never covers a phrase, and no empty line under one`, async ({ page }) => {
    test.setTimeout(120_000);
    if (fonts === "blocked") await page.route("**/*.woff2", (r) => r.abort());
    await page.setViewportSize({ width: 320, height: 800 });
    await openIn(page, { reducedMotion: "no-preference" });
    await hydrated(page);
    await page.evaluate(() => document.fonts.ready);
    const bad: string[] = [];
    for (const pct of [100, 130, 150, 175, 200]) {
      // After hydration (React resets <html>'s style attribute when it hydrates), as the browser's text size does.
      await page.evaluate((p) => document.documentElement.style.setProperty("font-size", `${p}%`), pct);
      for (let width = 320; width <= 416; width += 8) {
        await page.setViewportSize({ width, height: 800 });
        await settle(page);
        const m = await rolesLayout(page);
        const at = `${pct}% ${width}px`;
        const half = m.lh / 2;
        m.phrases.forEach((p, k) => {
          if (p.underPause) bad.push(`${at}: phrase ${k} runs ${p.underPause} px under Pause`);
          if (p.below >= half) bad.push(`${at}: an empty line under phrase ${k} (${p.below.toFixed(0)} px)`);
        });
        const beside = m.pause.top < m.box.bottom - 0.5;
        if (beside && new Set(m.phrases.map((p) => p.lines)).size > 1)
          bad.push(`${at}: Pause beside phrases of ${m.phrases.map((p) => p.lines)} lines`);
        if (beside) m.phrases.forEach((p, k) => p.above >= half && bad.push(`${at}: an empty line over phrase ${k} beside Pause`));
        if (!beside && m.pause.top > m.box.bottom + 8) bad.push(`${at}: Pause ${(m.pause.top - m.box.bottom).toFixed(0)} px under the phrase`);
      }
    }
    expect(bad).toEqual([]);
  });

// Review P3: the roles Pause is 32 px tall to sit on the text's baseline; on touch screens its hit area grows to
// 44 px without changing how it looks.
test("touch: the roles Pause has a 44 px hit area, and looks the same", async ({ browser }, info) => {
  test.skip(info.project.name === "firefox", "Playwright's Firefox has no touch (pointer: coarse) emulation");
  const context = await browser.newContext({ hasTouch: true, isMobile: info.project.name === "chromium", viewport: { width: 360, height: 780 } });
  const page = await context.newPage();
  await page.goto("/");
  expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches), "coarse pointer emulation").toBe(true);
  await hydrated(page);
  const hit = await page.locator(".roles .tool").evaluate((btn) => {
    const r = btn.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const at = (px: number, py: number) => btn.contains(document.elementFromPoint(px, py));
    return {
      height: r.height,
      // A 32 px box with a 44 px hit area answers 5 px above and below it; its 42 px width grows to the left.
      above: at(x, r.top - 5), below: at(x, r.bottom + 5), left: at(r.left - 5, y),
    };
  });
  expect(hit.height, "the visible box keeps its size").toBeLessThan(44);
  expect(hit).toMatchObject({ above: true, below: true, left: true });
  await context.close();
});

// Review P3: a saved motion=paused is the roles' Pause and nothing more. The figure is not a loop (one ~4 s run, then
// it stops), so it still trains once on load.
test("motion=paused holds the roles still, and the figure still trains once", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("motion", "paused"));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.reload();
  await expect(figure(page)).toHaveAttribute("data-state", "training", { timeout: 8_000 });
  await expect(cycle(page)).toHaveAttribute("data-state", "still");
  await trained(page);
  await expect(result(page)).toHaveText(RESULT);
  await expect(cycle(page)).toHaveAttribute("data-index", "0");
});

// Saved preferences from before the redesign (or edited by hand) must never break the page.
for (const [motion, theme, want] of [
  ["paused", "dark", { paused: true, theme: "dark" }],
  ["on", "light", { paused: false, theme: "light" }],
  ["garbage", "sepia", { paused: false, theme: "system" }],
] as const)
  test(`old saved preferences are safe: motion=${motion}, theme=${theme}`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto("/");
    await page.evaluate(([m, t]) => {
      localStorage.setItem("motion", m);
      localStorage.setItem("theme", t);
    }, [motion, theme]);
    await page.reload();
    await hydrated(page);
    await expect(cycle(page)).toHaveAttribute("data-state", want.paused ? "still" : "running");
    await expect(motionBtn(page)).toHaveAccessibleName(want.paused ? "Resume rotating roles" : "Pause rotating roles");
    await expect(themeBtn(page)).toHaveText(`Theme: ${want.theme}`);
    await trained(page);
    expect(errors).toEqual([]);
  });

// ---------- Figure 1: the network that trains ----------

test("figure trains on load (training, then done in about 4 s), shows computed numbers, then stops drawing", async ({ page }) => {
  await countFrames(page);
  await page.addInitScript(() => {
    const w = window as unknown as { __states: [string, number][] };
    w.__states = [];
    new MutationObserver((records) => {
      for (const r of records) {
        const el = r.target as HTMLElement;
        if (el.matches?.('[data-testid="figure"]')) w.__states.push([el.dataset.state ?? "", performance.now()]);
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-state"] });
  });
  await openIn(page, { reducedMotion: "no-preference" });
  await trained(page);
  const states = await page.evaluate(() => (window as unknown as { __states: [string, number][] }).__states);
  expect(states.map(([s]) => s)).toEqual(["training", "done"]);
  const took = states[1][1] - states[0][1];
  expect(took, `training took ${took} ms`).toBeGreaterThan(3_000);
  expect(took, `training took ${took} ms`).toBeLessThan(6_500);
  await expect(figure(page)).toHaveAttribute("data-run", "0");
  await expect(result(page)).toHaveText(RESULT);
  await expect(figure(page).locator(".fig-step")).toHaveText("step 160 of 160");
  // Done means done: no animation frame is requested once the run has finished.
  const before = await frames(page);
  await page.waitForTimeout(1_000);
  expect(await frames(page)).toBe(before);
  // It really drew: the network canvas has ink on it.
  const inked = await field(page).evaluate((cv) => {
    const c = cv as HTMLCanvasElement;
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n;
  });
  expect(inked).toBeGreaterThan(2_000);
});

test("the caption is real text in the static HTML, computed at build time", async ({ request }) => {
  const html = (await (await request.get("/")).text()).replaceAll("<!-- -->", ""); // React's text-node separators
  const m = html.match(/Loss went from \d\.\d\d to \d\.\d{3} in 160 steps, and it now labels \d{1,2} of 24 samples correctly\./);
  expect(m, "no computed result in the HTML").not.toBeNull();
  expect(html).toContain("4 inputs, three hidden layers of 7, 8 and 6, 3 outputs, on 24 samples.");
});

test("Retrain runs again on a new seed and announces its new numbers", async ({ page }) => {
  await openIn(page, { reducedMotion: "no-preference" });
  await trained(page);
  const first = await result(page).textContent();
  await expect(result(page)).toHaveAttribute("aria-live", "off"); // nothing is announced on load
  await figure(page).getByRole("button", { name: "Retrain" }).click();
  await expect(figure(page)).toHaveAttribute("data-state", "training");
  await expect(figure(page)).toHaveAttribute("data-run", "1");
  await expect(result(page)).toHaveAttribute("aria-live", "polite");
  // Review 2: emptying the caption moved everything under it on phones. The previous sentence stays (aria-busy, so
  // assistive tech waits for the new result) until the new one replaces it.
  await expect(result(page)).toHaveText(first!);
  await expect(result(page)).toHaveAttribute("aria-busy", "true");
  await trained(page);
  await expect(result(page)).toHaveText(RESULT);
  await expect(result(page)).not.toHaveAttribute("aria-busy", /.*/);
  expect(await result(page).textContent()).not.toBe(first);
});

test("reduced motion switched on mid-run finishes the run at once", async ({ page }) => {
  await openIn(page, { reducedMotion: "no-preference" });
  await expect(figure(page)).toHaveAttribute("data-state", "training", { timeout: 8_000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
  await expect(figure(page)).toHaveAttribute("data-state", "done", { timeout: 1_500 });
  await expect(result(page)).toHaveText(RESULT);
});

// Review P2: a late first frame (a busy main thread) trained every remaining step in one callback. Block the main
// thread for 1.5 s as training starts; every drawn frame may then advance the counter by at most 4 steps.
test("a late first frame never trains the rest of the run at once", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __steps: number[]; __blocked: boolean };
    w.__steps = [];
    w.__blocked = false;
    new MutationObserver((records) => {
      for (const r of records) {
        const el = r.target as HTMLElement;
        // The text node each draw put in (read from the record, not the element, which may have changed since).
        if (el.classList?.contains("fig-step")) {
          for (const node of r.addedNodes) {
            const m = node.textContent?.match(/^step (\d+) of 160$/);
            if (m) w.__steps.push(Number(m[1]));
          }
        }
        if (!w.__blocked && el.dataset?.testid === "figure" && el.dataset.state === "training") {
          w.__blocked = true;
          const end = performance.now() + 1_500;
          while (performance.now() < end) {}
        }
      }
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state"] });
  });
  await openIn(page, { reducedMotion: "no-preference" });
  await trained(page);
  const steps = await page.evaluate(() => (window as unknown as { __steps: number[] }).__steps);
  expect(steps.at(-1)).toBe(160);
  const jumps = steps.slice(1).map((s, i) => s - steps[i]).filter((d) => d > 0);
  expect(Math.max(...jumps), `steps drawn: ${steps.join(",")}`).toBeLessThanOrEqual(4);
});

// Review P3: data-state="done" once landed before React rendered the caption, so a reader of the state saw the old
// result (then empty after Retrain; now the previous one, kept while busy). When "done" is set, the caption already
// holds the final numbers and is no longer busy.
test("data-state done is set only once the caption holds the result", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __atDone: string[] };
    w.__atDone = [];
    new MutationObserver((records) => {
      for (const r of records) {
        const el = r.target as HTMLElement;
        if (el.dataset?.testid === "figure" && el.dataset.state === "done") {
          const res = el.querySelector(".result");
          w.__atDone.push((res?.textContent ?? "") + (res?.hasAttribute("aria-busy") ? " [busy]" : ""));
        }
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-state"] });
  });
  await openIn(page, { reducedMotion: "no-preference" });
  await trained(page);
  await figure(page).getByRole("button", { name: "Retrain" }).click();
  await expect(figure(page)).toHaveAttribute("data-run", "1");
  await trained(page);
  const atDone = await page.evaluate(() => (window as unknown as { __atDone: string[] }).__atDone);
  expect(atDone.length).toBeGreaterThanOrEqual(2);
  for (const text of atDone) expect(text).toMatch(RESULT);
});

// Review P3: the step counter's width changed with its digits ("step 9" to "step 10"), a small layout shift in
// Chromium. Its box is reserved: the same left edge and width for every step.
test("the step counter keeps one box while it counts", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __boxes: string[] };
    w.__boxes = [];
    new MutationObserver((records) => {
      for (const r of records) {
        const el = r.target as HTMLElement;
        // Only once the web fonts are in: a font swap legitimately changes the width once.
        if (el.classList?.contains("fig-step") && document.fonts.status === "loaded") {
          const b = el.getBoundingClientRect();
          w.__boxes.push(`${b.left.toFixed(1)}:${b.width.toFixed(1)}`);
        }
      }
    }).observe(document, { subtree: true, childList: true });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await openIn(page, { reducedMotion: "no-preference" });
  await trained(page);
  const boxes = await page.evaluate(() => (window as unknown as { __boxes: string[] }).__boxes);
  expect(boxes.length).toBeGreaterThan(10);
  expect([...new Set(boxes)], "step counter boxes (left:width)").toHaveLength(1);
});

// Review P3: before any script runs, the figure's head said "step 160 of 160", a finished run that hadn't happened.
// The static HTML says only how long the run is.
test("before scripts run, the figure head is neutral", async ({ browser }) => {
  const noJs = await browser.newContext({ javaScriptEnabled: false });
  const page = await noJs.newPage();
  await page.goto("/");
  await expect(page.locator(".fig-step")).toHaveText("160 steps");
  await noJs.close();
});

// Review 2: without JavaScript the roles' Pause showed but did nothing. It stays hidden (and out of the accessibility
// tree) until the page is hydrated, in a box that keeps its space, so it appears without moving anything. Without
// JavaScript the first role stands still.
for (const width of [320, 390, 1440])
  test(`without JavaScript at ${width} px: role 1 stands still, Pause and the scripted tools are hidden, space kept`, async ({ browser }) => {
    const viewport = { width, height: 900 };
    const noJs = await browser.newContext({ javaScriptEnabled: false, viewport });
    const page = await noJs.newPage();
    await page.goto("/");
    await expect(page.locator('.slots > [data-slot="on"]')).toHaveText(ROLES[0]);
    await expect(page.locator('.slots > [data-slot="on"]')).toBeVisible();
    await expect(page.locator(".cycle")).toHaveAttribute("data-state", "still");
    await expect(page.getByRole("button", { name: /rotating roles/ })).toHaveCount(0);
    await expect(page.locator(".roles .tool")).toBeHidden();
    // Review round 3 (F): Copy email, Retrain, Theme, QR code and Commands need JavaScript too. Hidden the same way.
    for (const name of SCRIPTED_TOOLS) await expect(page.getByRole("button", { name }), `${name} without JavaScript`).toHaveCount(0);
    // Leftover (2026-12-04): their kept boxes left empty space where no button would ever come (52 px under Email at
    // 320 px, where Copy email wraps to its own line). Without JavaScript at all (@media (scripting: none)) they take
    // no space; while JavaScript is on but not yet hydrated (below) they keep their boxes, so hydration moves nothing.
    const spaced: string[] = [];
    for (const el of await page.locator(".page .tool").all()) {
      await expect(el).toBeHidden();
      const box = await el.boundingBox();
      if (box && box.width * box.height > 0) spaced.push(`${(await el.textContent())?.trim()} ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
    expect(spaced, "scripted tools that take space without JavaScript").toEqual([]);
    const [ctas, pair] = await Promise.all([page.locator(".ctas").boundingBox(), page.locator(".ctas .pair").boundingBox()]);
    expect(ctas!.height, "no empty band under View resume and Email").toBeCloseTo(pair!.height, 0);
    await noJs.close();

    // The box before hydration: the same HTML with the app's scripts blocked (page.evaluate can't wait for the fonts
    // in Firefox with JavaScript off).
    const early = await browser.newContext({ viewport });
    const pre = await early.newPage();
    await pre.route((url) => url.pathname.startsWith("/_next/static/") && url.pathname.endsWith(".js"), (r) => r.abort());
    await pre.goto("/");
    await pre.evaluate(() => document.fonts.ready);
    await expect(pre.locator(".roles")).not.toHaveAttribute("data-ready", /.*/);
    await expect(pre.locator(".roles .tool")).toBeHidden();
    for (const el of await pre.locator(".page .tool").all()) {
      await expect(el).toBeHidden();
      expect((await el.boundingBox())?.height ?? 0, "before hydration a hidden tool keeps its box").toBeGreaterThanOrEqual(24);
    }
    const before = (await pre.locator(".roles").boundingBox())!;
    const placed = (p: Page) =>
      p.evaluate(() =>
        [".ctas", ".fig figcaption", ".foot", ".fig"].map((s) => {
          const r = document.querySelector(s)!.getBoundingClientRect();
          return `${s} ${Math.round(r.left)},${Math.round(r.top + scrollY)} ${Math.round(r.width)}x${Math.round(r.height)}`;
        }),
      );
    const placedBefore = await placed(pre);
    await early.close();

    const js = await browser.newContext({ viewport });
    const live = await js.newPage();
    await live.goto("/");
    await hydrated(live);
    await live.evaluate(() => document.fonts.ready);
    await expect(motionBtn(live)).toBeVisible();
    for (const name of SCRIPTED_TOOLS) await expect(live.getByRole("button", { name }), `${name} after hydration`).toBeVisible();
    const after = (await live.locator(".roles").boundingBox())!;
    expect(after.height, "the roles box is the same with and without JavaScript").toBeCloseTo(before.height, 0);
    expect(await placed(live), "the actions, caption and footer keep their place at hydration").toEqual(placedBefore);
    await js.close();
  });

test("figure: hidden from assistive tech except its caption, which names it", async ({ page }) => {
  await page.goto("/");
  await hydrated(page);
  for (const cv of await figure(page).locator("canvas").all()) await expect(cv).toHaveAttribute("aria-hidden", "true");
  await expect(figure(page).locator(".fig-head")).toHaveAttribute("aria-hidden", "true");
  const fig = page.getByRole("figure");
  await expect(fig).toHaveCount(1);
  await expect(fig).toHaveAccessibleName(/^A small network trains in your browser when this page opens/);
});

// No layout shift while the figure trains and the roles turn: the canvases and the roles line have their boxes before
// any script runs. Review 2: Retrain emptied the caption and refilled it ~4 s later (outside the 500 ms input window),
// moving the links by 21-42 px on phones, so a Retrain is part of the run, at 320, 360 and 390 px too.
// The Layout Instability API is Chromium-only: https://wicg.github.io/layout-instability/
test("no layout shift from the figure, Retrain or the roles", async ({ page }, info) => {
  test.skip(info.project.name !== "chromium", "layout-shift entries are Chromium-only");
  test.setTimeout(120_000); // four viewports, each a ~4 s run, a roles turn and a ~4 s Retrain
  await page.addInitScript(() => {
    const w = window as unknown as { __shift: number };
    w.__shift = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__shift += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  for (const vp of [...viewports, { name: "phone-360", width: 360, height: 780 }, { name: "phone-320", width: 320, height: 700 }]) {
    await page.setViewportSize(vp);
    await openIn(page, { reducedMotion: "no-preference" });
    await trained(page);
    await expect(cycle(page)).toHaveAttribute("data-index", "1", { timeout: 6_000 });
    await page.waitForTimeout(600); // let the phrase's transition land
    expect(await page.evaluate(() => (window as unknown as { __shift: number }).__shift), vp.name).toBeLessThan(0.001);
    await figure(page).getByRole("button", { name: "Retrain" }).click();
    await expect(figure(page)).toHaveAttribute("data-run", "1");
    await trained(page);
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => (window as unknown as { __shift: number }).__shift), `${vp.name} after Retrain`).toBeLessThan(0.001);
  }
});

// Review round 3 (D, P2): when the web fonts arrived late, the fallback had wrapped differently: on 375/390 px phones
// Copy email had its own line under View resume and Email, so the row and everything under it jumped 52 px (Chromium
// CLS 0.148), and the caption lost a line (21 px). (C, P3): at 1440 px the roles box was two lines in the fallback and
// shrank to one at the swap (CLS 0.029-0.082). The fallbacks are metric-matched local fonts and every measure is in
// rem, so the fallback wraps like the web font: nothing on screen moves from first paint to the swap, or with the fonts
// blocked. Every box is sampled each frame in all engines; Chromium also reports layout-shift entries. Like the Layout
// Instability API, a move counts when the box is in the viewport: Geist is proportional, so no local font wraps every
// paragraph exactly like it, and a paragraph below the fold may still gain or lose a line (recorded, see design.md).
const LOAD_TRACK = [".name", ".roles", ".status", ".ctas", ".fig", ".fig figcaption", "#links", ".feat", ".skills", ".foot"];
for (const fonts of ["late", "blocked"] as const)
  for (const width of [320, 360, 375, 390, 414, 1024, 1440])
    test(`web fonts ${fonts} at ${width} px: nothing on screen moves while the page loads`, async ({ page }, info) => {
      // font-display: optional (app/layout.tsx): a late font may never apply, and Firefox and WebKit then never report
      // it "loaded" (Chromium does). The test waits for the delayed files to be delivered, whatever the engine does next.
      const woff = { asked: 0, done: 0 };
      page.on("requestfinished", (q) => { if (q.url().endsWith(".woff2")) woff.done++; });
      page.on("requestfailed", (q) => { if (q.url().endsWith(".woff2")) woff.done++; });
      if (fonts === "late")
        await page.route("**/*.woff2", async (r) => {
          woff.asked++;
          await new Promise((ok) => setTimeout(ok, 1_200));
          await r.continue();
        });
      else await page.route("**/*.woff2", (r) => r.abort());
      await page.addInitScript((track: string[]) => {
        const w = window as unknown as { __moves: string[]; __offscreen: string[]; __shift: number; __early: boolean | null };
        w.__moves = [];
        w.__offscreen = [];
        w.__shift = 0;
        w.__early = null;
        try {
          new PerformanceObserver((list) => {
            for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__shift += e.value;
          }).observe({ type: "layout-shift", buffered: true });
        } catch {
          // layout-shift entries are Chromium-only; the box sampler below covers every engine.
        }
        const last = new Map<string, string>();
        const sample = () => {
          // Whether the first sample was drawn before the web fonts were in (it must be, or the test proves nothing).
          if (w.__early === null) w.__early = ![...document.fonts].some((f) => f.family === "Geist" && f.status === "loaded");
          for (const sel of track) {
            const r = document.querySelector(sel)?.getBoundingClientRect();
            if (!r) continue;
            const now = `${(r.top + scrollY).toFixed(1)}/${r.height.toFixed(1)}/${r.width.toFixed(1)}`;
            const prev = last.get(sel);
            if (prev && prev !== now) {
              const [a, b] = [prev, now].map((s) => s.split("/").map(Number));
              // On screen before or after: its top edge is above the fold (the page is not scrolled).
              const seen = Math.min(a[0], b[0]) - scrollY < innerHeight;
              if (a.some((v, i) => Math.abs(v - b[i]) > 0.5)) (seen ? w.__moves : w.__offscreen).push(`${Math.round(performance.now())}ms ${sel} ${prev} -> ${now}`);
            }
            last.set(sel, now);
          }
          requestAnimationFrame(sample);
        };
        document.addEventListener("DOMContentLoaded", () => requestAnimationFrame(sample));
      }, LOAD_TRACK);
      await page.setViewportSize({ width, height: width >= 1024 ? 900 : 844 });
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto("/");
      await hydrated(page);
      await page.evaluate(() => document.fonts.ready);
      const loaded = () => page.evaluate(() => [...document.fonts].filter((f) => !/Fallback/.test(f.family) && f.status === "loaded").map((f) => f.family));
      if (fonts === "late") {
        await expect.poll(() => woff.asked, { timeout: 8_000 }).toBeGreaterThanOrEqual(2); // Geist and JetBrains Mono
        await expect.poll(() => woff.done >= woff.asked, { timeout: 8_000 }).toBe(true);
      } else expect(await loaded(), "web fonts loaded").toEqual([]);
      await page.waitForTimeout(600); // a re-fit after the swap would land within a frame or two
      const got = await page.evaluate(() => {
        const w = window as unknown as { __moves: string[]; __offscreen: string[]; __shift: number; __early: boolean };
        return { __moves: w.__moves, __offscreen: w.__offscreen, __shift: w.__shift, __early: w.__early };
      });
      if (got.__offscreen.length) await info.attach("below the fold", { body: got.__offscreen.join("\n"), contentType: "text/plain" });
      expect(got.__early, "first frame drawn in the fallback fonts").toBe(true);
      expect(got.__moves, "boxes that moved").toEqual([]);
      expect(got.__shift, "Chromium layout-shift score").toBeLessThan(0.001);
    });

// Leftover (2026-12-04): without JavaScript, Firefox never loaded the metric-matched fallback faces before the web fonts
// arrived (it loads a later family in font-family only once the one before it has loaded or failed), so it drew the
// plain system fonts and the late swap moved the page: Copy email's kept box wrapped under Email at 360 px (52 px,
// gone now that the tools take no space without JavaScript), the caption gained a line at 320 px (21 px) and the
// skills sentence at 1440 px (19 px). globals.css's body::before/::after make every engine load the fallback faces
// with no script. Page scripts are off, so the boxes are read twice (Playwright's evaluate still works): once in the
// fallback, once after the web fonts arrive.
for (const width of [320, 360, 390, 1440])
  test(`without JavaScript, late web fonts at ${width} px: nothing on screen moves at the swap`, async ({ browser }) => {
    const height = width >= 1024 ? 900 : 844;
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width, height } });
    const page = await ctx.newPage();
    const woff = { asked: 0, done: 0 };
    page.on("requestfinished", (q) => { if (q.url().endsWith(".woff2")) woff.done++; });
    page.on("requestfailed", (q) => { if (q.url().endsWith(".woff2")) woff.done++; });
    await page.route("**/*.woff2", async (r) => {
      woff.asked++;
      await new Promise((ok) => setTimeout(ok, 2_500));
      await r.continue();
    });
    const grab = () =>
      page.evaluate((track) => {
        const boxes: Record<string, string> = {};
        for (const sel of track) {
          const r = document.querySelector(sel)?.getBoundingClientRect();
          if (r && r.top + scrollY < innerHeight) boxes[sel] = `${(r.top + scrollY).toFixed(1)}/${r.height.toFixed(1)}/${r.width.toFixed(1)}`;
        }
        const geist = [...document.fonts].some((f) => f.family === "Geist" && f.status === "loaded");
        return { boxes, geist, fallbacks: [...document.fonts].filter((f) => / Fallback ./.test(f.family) && f.status === "loaded").map((f) => f.family) };
      }, LOAD_TRACK);
    await page.goto("/", { waitUntil: "commit" });
    await page.waitForSelector(".foot", { state: "attached" });
    // Firefox applies the fallback faces 25-110 ms after its first paint (a known limit, design.md): read once a sans
    // and a mono fallback face are in, or after 0.6 s if none is, well before the web fonts (2.5 s late).
    await expect
      .poll(async () => (await grab()).fallbacks.length, { timeout: 600 })
      .toBeGreaterThanOrEqual(2)
      .catch(() => {});
    await page.waitForTimeout(200);
    const early = await grab();
    expect(early.geist, "the early read is before the web fonts").toBe(false);
    // The delayed files are in; with font-display: optional the engine may or may not apply them, and nothing may move
    await expect.poll(() => woff.asked, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
    await expect.poll(() => woff.done >= woff.asked, { timeout: 10_000 }).toBe(true);
    await page.waitForTimeout(300);
    const late = await grab();
    await ctx.close();
    const moved = Object.keys(early.boxes).filter((k) => early.boxes[k] !== late.boxes[k]).map((k) => `${k} ${early.boxes[k]} -> ${late.boxes[k]}`);
    expect(moved, `boxes on screen that moved at the swap (fallback faces loaded early: ${early.fallbacks.join(", ") || "none"})`).toEqual([]);
  });

// ---------- footer: Theme, QR code, Commands ----------

test("the footer holds Theme, QR code and Commands, in that order", async ({ page }) => {
  await page.goto("/");
  await hydrated(page);
  const names = await page.locator(".foot button").evaluateAll((bs) =>
    bs.filter((b) => b.getClientRects().length).map((b) => {
      const copy = b.cloneNode(true) as Element;
      copy.querySelector("kbd")?.remove(); // the shortcut keycap
      return copy.textContent!.trim();
    }),
  );
  expect(names).toEqual(["Theme: system", "QR code", "Commands"]);
  await expect(page.locator(".identity").getByRole("button", { name: /Theme|QR/ })).toHaveCount(0);
});

// T1: the browser UI colour follows a manual mode, from the first paint (pre-paint script) and after hydration.
// The effective colour is the first theme-color meta whose media matches (HTML spec). Exactly two metas, always:
// a pre-paint change to `content` once made React's hydration insert a duplicate.
test("theme-color follows a manual colour mode, and System restores the media metas", async ({ page }) => {
  const DARK = "#0c0d0f";
  const LIGHT = "#fcfcfd";
  const SYSTEM = [`(prefers-color-scheme: dark) ${DARK}`, `(prefers-color-scheme: light) ${LIGHT}`];
  const metas = () =>
    page.locator('meta[name="theme-color"]').evaluateAll((ms) => ms.map((m) => `${m.getAttribute("media")} ${m.getAttribute("content")}`));
  const effective = () =>
    page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
      return { count: all.length, color: all.find((m) => !m.media || matchMedia(m.media).matches)?.content };
    });
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const all = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
      (window as unknown as { __tc: unknown }).__tc = {
        count: all.length,
        color: all.find((m) => !m.media || matchMedia(m.media).matches)?.content,
      };
    });
  });
  await openIn(page, { colorScheme: "light" });
  await hydrated(page);
  expect(await metas()).toEqual(SYSTEM);
  expect(await effective()).toEqual({ count: 2, color: LIGHT });
  await chooseTheme(page, "dark");
  await expect.poll(effective).toEqual({ count: 2, color: DARK });
  await page.reload();
  expect(await page.evaluate(() => (window as unknown as { __tc: unknown }).__tc)).toEqual({ count: 2, color: DARK }); // before hydration
  await hydrated(page);
  expect(await effective()).toEqual({ count: 2, color: DARK });
  await page.emulateMedia({ colorScheme: "dark" });
  await chooseTheme(page, "light");
  await expect.poll(effective).toEqual({ count: 2, color: LIGHT });
  await chooseTheme(page, "system");
  await expect.poll(metas).toEqual(SYSTEM);
  expect(await effective()).toEqual({ count: 2, color: DARK }); // the emulated dark scheme
});

// T1 after a client-side navigation: the route change makes Next render the viewport's theme-color metas again with
// their own media queries, so a manual mode must be re-applied after every route change, not only at first paint.
test("theme-color keeps a manual mode across a client-side navigation (Back to links)", async ({ page }) => {
  const fixture = readFileSync(path.resolve("e2e/fixtures/resume-fixture.pdf"));
  await page.route("https://portfolio.abhinesh.codes/resume.pdf", (route) =>
    route.fulfill({ status: 200, body: fixture, headers: { "content-type": "application/pdf", "access-control-allow-origin": "*" } }),
  );
  const effective = () =>
    page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
      return { count: all.length, color: all.find((m) => !m.media || matchMedia(m.media).matches)?.content };
    });
  await openIn(page, { colorScheme: "light" });
  await hydrated(page);
  await chooseTheme(page, "dark");
  await expect.poll(effective).toEqual({ count: 2, color: "#0c0d0f" });
  await resume(page).click();
  await expect(page).toHaveURL(/\/resume\/$/);
  await expect(page.locator(".viewer")).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
  expect(await effective()).toEqual({ count: 2, color: "#0c0d0f" });
  // A marker on window survives only a client-side navigation, which proves Back is one.
  await page.evaluate(() => ((window as unknown as { __spa: number }).__spa = 1));
  await page.getByRole("link", { name: "Back to links" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "Abhinesh Gangwar" })).toBeVisible();
  await hydrated(page);
  expect(await page.evaluate(() => (window as unknown as { __spa?: number }).__spa)).toBe(1);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  // Settle: let any late head update land, then the manual mode must still be the effective colour.
  await page.waitForTimeout(500);
  expect(await effective()).toEqual({ count: 2, color: "#0c0d0f" });
});

test("the Theme button steps System, Light, Dark, overrides the OS and persists", async ({ page }) => {
  await openIn(page, { colorScheme: "light" });
  await hydrated(page);
  await expect(themeBtn(page)).toHaveText("Theme: system");
  await themeBtn(page).click();
  await expect(themeBtn(page)).toHaveText("Theme: light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await themeBtn(page).click();
  await expect(themeBtn(page)).toHaveText("Theme: dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(12, 13, 15)");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await hydrated(page);
  await expect(themeBtn(page)).toHaveText("Theme: dark");
  await themeBtn(page).click();
  await expect(themeBtn(page)).toHaveText("Theme: system");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(252, 252, 253)");
});

test("a theme change redraws the finished figure in the new colours, without a new run", async ({ page }) => {
  await openIn(page, { colorScheme: "light", reducedMotion: "reduce" });
  await trained(page);
  const pixels = () => field(page).evaluate((cv) => (cv as HTMLCanvasElement).toDataURL());
  const light = await pixels();
  await chooseTheme(page, "dark");
  await expect.poll(pixels).not.toBe(light);
  await expect(figure(page)).toHaveAttribute("data-run", "0");
  await expect(figure(page)).toHaveAttribute("data-state", "done");
});

test("copy email: success message", async ({ page, context }, info) => {
  test.skip(info.project.name !== "chromium", "clipboard permissions are Chromium-only in Playwright");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await hydrated(page);
  await page.getByRole("button", { name: "Copy email" }).click();
  await expect(page.getByRole("status")).toHaveText("Copied work.abhinesh@gmail.com");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("work.abhinesh@gmail.com");
});

test("copy email: failure shows the address instead", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) } });
  });
  await page.goto("/");
  await hydrated(page);
  await page.getByRole("button", { name: "Copy email" }).click();
  await expect(page.getByRole("status")).toHaveText("Couldn't copy. The address is work.abhinesh@gmail.com");
});

// F12: the message overlays the page (a fixed toast) instead of pushing the actions down.
for (const vp of viewports)
  test(`copy email toast never shifts the layout ${vp.name}`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) } });
    });
    await page.setViewportSize(vp);
    await openIn(page, { reducedMotion: "reduce" });
    await hydrated(page);
    const status = page.getByRole("status");
    await expect(status).toBeAttached(); // the live region exists before any message, so the message is announced
    const before = (await page.locator(".ctas").boundingBox())!;
    const sheet = (await page.locator(".identity").boundingBox())!;
    await page.getByRole("button", { name: "Copy email" }).click();
    await expect(status).toHaveText("Couldn't copy. The address is work.abhinesh@gmail.com");
    expect((await page.locator(".ctas").boundingBox())!.y).toBe(before.y);
    expect((await page.locator(".identity").boundingBox())!.height).toBe(sheet.height);
    await expect(status).toBeInViewport({ ratio: 1 });
  });

test("QR dialog opens from the footer, traps focus natively and closes with Escape", async ({ page, request }) => {
  await page.goto("/");
  await hydrated(page);
  const trigger = page.locator(".foot").getByRole("button", { name: "QR code" });
  // Keyboard path: Safari/WebKit never focuses a button on mouse click, so focus-return is a keyboard concern.
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Scan to open this page" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await expect(dialog.getByRole("img", { name: "QR code for https://links.abhinesh.codes" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  const qr = await request.get("/qr.svg");
  expect(qr.status()).toBe(200);
  expect((await qr.text()).startsWith("<svg")).toBe(true);
});

test("keyboard: skip link first, then reaches every link", async ({ page }, info) => {
  // Playwright WebKit follows Safari's default: Tab skips links (a user setting turns it on). Probed with
  // Tab, Alt+Tab, Meta+Tab and Control+Tab on 2026-10-12: none reach links, so link order is checked elsewhere.
  test.skip(info.project.name === "webkit", "Safari's default Tab order skips links");
  const tab = "Tab";
  await page.goto("/");
  await hydrated(page);
  await page.keyboard.press(tab);
  const skip = page.getByRole("link", { name: "Skip to links" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  const links = await page.locator("main a[href]").count();
  const seen = new Set<string>();
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press(tab);
    const href = await page.evaluate(() => (document.activeElement as HTMLAnchorElement | null)?.getAttribute("href"));
    if (href) seen.add(href);
  }
  expect(seen.size).toBeGreaterThanOrEqual(links - 1);
});

// ---------- command menu ----------

test.describe("command menu", () => {
  const menu = (page: Page) => page.getByRole("dialog", { name: "Command menu" });
  const box = (page: Page) => page.getByRole("combobox", { name: "Search commands" });
  const opener = (page: Page) => page.locator(".foot").getByRole("button", { name: "Commands" });

  for (const [platform, keys, label] of [
    ["Win32", "ctrl", "Ctrl K"],
    ["MacIntel", "mac", `${String.fromCodePoint(0x2318)} K`],
  ] as const)
    test(`shortcut keycap follows the platform (${platform}) and shows once`, async ({ page }) => {
      await page.addInitScript((p) => {
        Object.defineProperty(navigator, "userAgentData", { value: undefined, configurable: true });
        Object.defineProperty(navigator, "platform", { value: p, configurable: true });
      }, platform);
      await page.goto("/");
      await hydrated(page);
      await expect(page.locator(".cmd")).toHaveAttribute("data-keys", keys);
      await expect(page.locator(".cmd kbd")).toHaveText(label);
      await expect(page.locator("kbd")).toHaveCount(2); // the Commands button and the menu's Esc keycap
      await page.keyboard.press(keys === "mac" ? "Meta+k" : "Control+k");
      await expect(menu(page)).toBeVisible();
    });

  test("commands are grouped (Open, Profiles, Actions, Display) and arrows cross the groups", async ({ page }) => {
    // Full motion: all 17 commands. Under reduced motion the roles' pause is left out (its own test below).
    await openIn(page, { reducedMotion: "no-preference" });
    await hydrated(page);
    await page.keyboard.press("Control+k");
    const list = page.getByRole("listbox", { name: "Commands" });
    const groupsIn = list.getByRole("group");
    await expect(groupsIn).toHaveCount(4);
    for (const [name, count] of [["Open", 4], ["Profiles", 6], ["Actions", 3], ["Display", 4]] as const) {
      await expect(list.getByRole("group", { name }).getByRole("option")).toHaveCount(count);
    }
    await page.keyboard.press("Home");
    await expect(box(page)).toHaveAttribute("aria-activedescendant", "cmd-0");
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowDown");
    await expect(box(page)).toHaveAttribute("aria-activedescendant", "cmd-4");
    await expect(list.getByRole("group", { name: "Profiles" }).locator("#cmd-4")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("End");
    await expect(list.getByRole("group", { name: "Display" }).locator("#cmd-16")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowDown"); // wraps to the first group
    await expect(box(page)).toHaveAttribute("aria-activedescendant", "cmd-0");
    // Filtering hides empty groups; every option keeps a detail.
    await box(page).fill("git");
    await expect(groupsIn).toHaveCount(1);
    await expect(list.getByRole("group", { name: "Profiles" })).toBeVisible();
    await box(page).fill("");
    const details = await list.locator('[role="option"] .detail').allTextContents();
    expect(details).toHaveLength(17);
    for (const d of details) expect(d.trim(), "empty detail").not.toBe("");
  });

  test("touch: a real Close button replaces the Esc keycap, and the search keeps its width at 320 px", async ({ browser }, info) => {
    test.skip(info.project.name === "firefox", "Playwright's Firefox has no touch (pointer: coarse) emulation");
    const context = await browser.newContext({ hasTouch: true, isMobile: info.project.name === "chromium", viewport: { width: 320, height: 640 } });
    const page = await context.newPage();
    await page.goto("/");
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches), "coarse pointer emulation").toBe(true);
    await hydrated(page);
    await expect(opener(page).locator("kbd")).toBeHidden(); // no shortcut on a touch screen
    await opener(page).click();
    await expect(menu(page)).toBeVisible();
    const close = menu(page).getByRole("button", { name: "Close" });
    await expect(close).toBeVisible();
    await expect(menu(page).locator("kbd")).toBeHidden();
    expect((await box(page).boundingBox())!.width).toBeGreaterThanOrEqual(150);
    // N2: the whole placeholder fits beside the Close button (it was cut off at 320 px).
    await page.evaluate(() => document.fonts.ready);
    const fit = await box(page).evaluate((el: HTMLInputElement) => {
      const cs = getComputedStyle(el);
      const ctx = document.createElement("canvas").getContext("2d")!;
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      return { text: ctx.measureText(el.placeholder).width, room: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) };
    });
    expect(fit.text, "placeholder is cut off").toBeLessThanOrEqual(fit.room);
    const target = (await close.boundingBox())!;
    expect(target.height).toBeGreaterThanOrEqual(44);
    expect(target.width).toBeGreaterThanOrEqual(44);
    await close.click();
    await expect(menu(page)).toBeHidden();
    await context.close();
  });

  // Item 4: with a 32 px browser font at 390 px, a long label wraps inside its row.
  test("options stay inside the menu with a 32 px root font at 390 px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openIn(page, { reducedMotion: "reduce" });
    await hydrated(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = "32px"));
    await page.keyboard.press("Control+k");
    await expect(menu(page)).toBeVisible();
    const over = await page.getByRole("listbox", { name: "Commands" }).evaluate((list) => {
      const edge = list.getBoundingClientRect().right;
      return [...list.querySelectorAll('[role="option"]')].flatMap((o) => {
        const label = o.firstElementChild!.getBoundingClientRect();
        const row = o.getBoundingClientRect();
        const bad = o.scrollWidth > o.clientWidth + 0.5 || label.right > row.right + 0.5 || row.right > edge + 0.5;
        return bad ? [`${o.textContent} scroll ${o.scrollWidth}/${o.clientWidth} label ${label.right} row ${row.right} list ${edge}`] : [];
      });
    });
    expect(over).toEqual([]);
  });

  // N1: a menu scrolled down and closed opens again at the top of its list.
  test("reopening the menu starts the list at the top", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 600 });
    await openIn(page, { reducedMotion: "reduce" });
    await hydrated(page);
    await page.keyboard.press("Control+k");
    const list = page.getByRole("listbox", { name: "Commands" });
    const scroll = () => list.evaluate((el) => ({ top: el.scrollTop, room: el.scrollHeight - el.clientHeight }));
    expect((await scroll()).room, "the list must scroll for this test").toBeGreaterThan(0);
    await list.evaluate((el) => (el.scrollTop = el.scrollHeight)); // a wheel or touch scroll
    expect((await scroll()).top).toBeGreaterThan(0);
    await page.keyboard.press("Escape");
    await expect(menu(page)).toBeHidden();
    await page.keyboard.press("Control+k");
    await expect(menu(page)).toBeVisible();
    expect((await scroll()).top).toBe(0);
  });

  test("fine pointer: the Esc keycap shows and the Close button is hidden", async ({ page }) => {
    await page.goto("/");
    await hydrated(page); // the shortcut listener is attached on hydration
    await page.keyboard.press("Control+k");
    await expect(menu(page)).toBeVisible();
    await expect(menu(page).locator("kbd")).toBeVisible();
    await expect(menu(page).getByRole("button", { name: "Close" })).toBeHidden();
  });

  test("Ctrl+K opens it on Open resume, typing filters, arrows move, Enter opens the resume", async ({ page }) => {
    await page.goto("/");
    await expect(opener(page)).toHaveAttribute("aria-keyshortcuts", "Control+K Meta+K");
    await hydrated(page); // the shortcut listener is attached on hydration
    await page.keyboard.press("Control+k");
    await expect(menu(page)).toBeVisible();
    await expect(box(page)).toBeFocused();
    await expect(box(page)).toHaveAttribute("aria-activedescendant", "cmd-0");
    await expect(page.getByRole("option")).toHaveCount(17);
    await box(page).fill("git");
    await expect(page.getByRole("option")).toHaveText([/^GitHubstrange-exe$/]);
    await box(page).fill("");
    await expect(box(page)).toHaveAttribute("aria-activedescendant", "cmd-0");
    await page.keyboard.press("ArrowDown");
    await expect(box(page)).toHaveAttribute("aria-activedescendant", "cmd-1");
    await expect(page.locator("#cmd-1")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp"); // wraps to the last option
    await expect(box(page)).toHaveAttribute("aria-activedescendant", "cmd-16");
    await page.keyboard.press("Home");
    await page.keyboard.press("Enter"); // "Open resume"
    await expect(page).toHaveURL(/\/resume\/$/);
  });

  // L2: the portfolio's open-source section, from the Open group. The portfolio is mocked: no live request.
  test("Open source work sits in the Open group and opens the portfolio's open-source section", async ({ page }) => {
    await page.route("https://portfolio.abhinesh.codes/**", (r) =>
      r.fulfill({ status: 200, contentType: "text/html", body: '<!doctype html><title>stub</title><section id="open-source">stub</section>' }),
    );
    await page.goto("/");
    await hydrated(page);
    await page.keyboard.press("Control+k");
    const list = page.getByRole("listbox", { name: "Commands" });
    const option = list.getByRole("group", { name: "Open" }).getByRole("option", { name: /^Open source work/ });
    await expect(option).toHaveCount(1);
    await expect(option.locator(".detail")).toHaveText("portfolio.abhinesh.codes/#open-source");
    await box(page).fill("open source");
    await expect(page.getByRole("option")).toHaveText([/^Open source work/]);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("https://portfolio.abhinesh.codes/#open-source");
  });

  test("empty state, Escape closes, focus returns to the Commands button", async ({ page }) => {
    await page.goto("/");
    await hydrated(page);
    await opener(page).focus();
    await page.keyboard.press("Enter");
    await expect(menu(page)).toBeVisible();
    await box(page).fill("zzzz");
    await expect(page.getByRole("option")).toHaveText(["No match. Try resume, email or GitHub."]);
    await expect(box(page)).not.toHaveAttribute("aria-activedescendant", /.*/);
    await page.keyboard.press("Escape");
    await expect(menu(page)).toBeHidden();
    await expect(opener(page)).toBeFocused();
    await page.keyboard.press("Control+k");
    await page.keyboard.press("Control+k"); // toggles closed
    await expect(menu(page)).toBeHidden();
  });

  test("actions run through the page's own tools: theme, copy email, pausing the roles", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) } });
    });
    await openIn(page, { colorScheme: "light", reducedMotion: "no-preference" });
    await hydrated(page);
    await page.keyboard.press("Control+k");
    await box(page).fill("theme: dark");
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(themeBtn(page)).toHaveText("Theme: dark");
    await expect(menu(page)).toBeHidden();
    await page.keyboard.press("Control+k");
    await box(page).fill("copy");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("status")).toHaveText("Couldn't copy. The address is work.abhinesh@gmail.com");
    await page.keyboard.press("Control+k");
    await box(page).fill("roles");
    await page.keyboard.press("Enter");
    await expect(cycle(page)).toHaveAttribute("data-state", "still");
    await expect(motionBtn(page)).toHaveAccessibleName("Resume rotating roles");
  });

  // Review P3: with reduced motion the roles never move and their Pause is hidden, so the menu doesn't offer it either.
  test("reduced motion: the menu has no roles pause command", async ({ page }) => {
    await openIn(page, { reducedMotion: "reduce" });
    await hydrated(page);
    await page.keyboard.press("Control+k");
    await expect(menu(page)).toBeVisible();
    await expect(menu(page).getByRole("option")).toHaveCount(16);
    await box(page).fill("roles");
    // Only the menu's empty state, itself a disabled option.
    await expect(menu(page).getByRole("option")).toHaveText(["No match. Try resume, email or GitHub."]);
    // Switched back to full motion, the command returns.
    await page.keyboard.press("Escape");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.keyboard.press("Control+k");
    await box(page).fill("roles");
    await expect(menu(page).getByRole("option", { name: /Pause or resume the roles/ })).toHaveCount(1);
  });

  test("open menu passes axe in both modes", async ({ page }) => {
    for (const scheme of ["light", "dark"] as const) {
      await openIn(page, { colorScheme: scheme, reducedMotion: "reduce" });
      await hydrated(page);
      await page.keyboard.press("Control+k");
      await expect(menu(page)).toBeVisible();
      const axe = await new AxeBuilder({ page }).include(".palette").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(axe.violations.map((v) => `${scheme} ${v.id}: ${v.nodes.length}`)).toEqual([]);
    }
  });
});

// ---------- tokens, shape, tall screens ----------

// F16/R4: on a tall screen the page fills the viewport (the footer ends at the bottom, no empty band); when the
// content is taller, the footer simply follows it. Either way the footer is the last thing on the page.
for (const vp of [{ width: 1440, height: 900 }, { width: 1920, height: 1080 }, { width: 1024, height: 1366 }])
  test(`${vp.width}x${vp.height}: the footer ends the page, at the bottom of the viewport or below it`, async ({ page }) => {
    await page.setViewportSize(vp);
    await openIn(page, { reducedMotion: "reduce" });
    const m = await page.evaluate(() => {
      const f = document.querySelector(".foot")!.getBoundingClientRect();
      const pad = parseFloat(getComputedStyle(document.querySelector(".page")!).paddingBottom);
      return { bottom: f.bottom + scrollY, pad, vh: innerHeight, docH: document.documentElement.scrollHeight };
    });
    expect(m.docH).toBeGreaterThanOrEqual(m.vh);
    expect(Math.abs(m.bottom + m.pad - m.docH)).toBeLessThanOrEqual(1);
  });

test("phone: nothing stretches, the footer follows the content", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openIn(page, { reducedMotion: "reduce" });
  const m = await page.evaluate(() => {
    const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    return { moreBottom: r(".more").bottom, lastBottom: r(".skills").bottom, footTop: r(".foot").top };
  });
  expect(Math.abs(m.moreBottom - m.lastBottom)).toBeLessThanOrEqual(1);
  expect(Math.abs(m.footTop - m.moreBottom - 40)).toBeLessThanOrEqual(1); // the page's 40 px gap
});

// T2: one dark palette, right in all six OS scheme x colour mode combinations.
test("one dark palette: every OS scheme and colour mode resolves to the right tokens", async ({ page }) => {
  const css = readFileSync(path.resolve("app/globals.css"), "utf8");
  for (const token of ["--bg", "--tint", "--rule", "--text", "--muted", "--accent", "--ink", "--mark"])
    expect(css.match(new RegExp(`^\\s*${token}:`, "gm")), `${token} declared more than once`).toHaveLength(1);
  const DARK = { bg: "rgb(12, 13, 15)", text: "rgb(242, 243, 245)", accent: "rgb(134, 162, 255)", ink: "242 243 245", scheme: "dark" };
  const LIGHT = { bg: "rgb(252, 252, 253)", text: "rgb(22, 22, 22)", accent: "rgb(47, 84, 235)", ink: "22 22 22", scheme: "light" };
  for (const os of ["light", "dark"] as const) {
    await openIn(page, { colorScheme: os, reducedMotion: "reduce" });
    for (const mode of ["system", "light", "dark"] as const) {
      const got = await page.evaluate((mode) => {
        const d = document.documentElement;
        if (mode === "system") delete d.dataset.theme;
        else d.dataset.theme = mode;
        const probe = document.createElement("span");
        document.body.append(probe);
        const color = (t: string) => ((probe.style.color = `var(${t})`), getComputedStyle(probe).color);
        const res = { bg: getComputedStyle(document.body).backgroundColor, text: color("--text"), accent: color("--accent"), ink: getComputedStyle(d).getPropertyValue("--ink").trim(), scheme: getComputedStyle(d).colorScheme };
        probe.remove();
        return res;
      }, mode);
      expect(got, `${os} OS, ${mode} mode`).toEqual(mode === "dark" || (mode === "system" && os === "dark") ? DARK : LIGHT);
    }
  }
});

// Converged: square everywhere (IBM) and no drop shadows; brand assets use the live palette, not Precision's.
test("square geometry, no shadows, and brand assets use the live palette", async ({ page }) => {
  const css = readFileSync(path.resolve("app/globals.css"), "utf8");
  expect(css.split("\n").filter((l) => /border-radius/.test(l)), "a radius in the stylesheet").toEqual([]);
  expect(css.split("\n").filter((l) => /box-shadow:[^;]*\d+px \d+px/.test(l)), "a drop shadow").toEqual([]);
  for (const file of ["app/icon.svg", "scripts/gen-images.mjs"]) {
    const src = readFileSync(path.resolve(file), "utf8").toLowerCase();
    for (const old of ["#08090a", "#7c9cff", "#f7f8f8", "#8a8f98", "247,248,248"]) expect(src, `${file} still uses ${old}`).not.toContain(old);
    expect(src, `${file} uses the dark --bg`).toContain("#0c0d0f");
    expect(src, `${file} uses the dark accent`).toContain("#86a2ff");
  }
  await page.goto("/");
  const rounded = await page.evaluate(() =>
    [...document.querySelectorAll("main *")].filter((el) => getComputedStyle(el).borderTopLeftRadius !== "0px").map((el) => el.className),
  );
  expect(rounded).toEqual([]);
});

// public/tab-icon.js: the tab icon redraws the monogram on a 7 s loop, from a PNG frame on one <link rel="icon">.
const tabIcon = (page: Page) => page.locator("#tab-icon-live");
const iconLinks = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('link[rel~="icon"]')].map((l) => l.id || l.getAttribute("href")));

test("tab icon: loops while visible, as the only icon link, with no console errors", async ({ page }) => {
  const errors = collectErrors(page);
  await openIn(page, { reducedMotion: "no-preference" });
  await hydrated(page); // React re-inserts the icon links it rendered when it hydrates; they must not come back
  await expect(page.locator("html")).toHaveAttribute("data-tab-icon", "looping");
  expect(await iconLinks(page)).toEqual(["tab-icon-live"]);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  // The draw-in lasts 1.6 s after the loop starts: frames change during it.
  const frames = new Set<string>();
  for (let i = 0; i < 8; i++) {
    frames.add((await tabIcon(page).getAttribute("href"))!);
    await page.waitForTimeout(150);
  }
  expect([...frames].every((f) => f.startsWith("data:image/png;base64,"))).toBe(true);
  expect(frames.size).toBeGreaterThan(1);
  expect(errors).toEqual([]);
});

// The first version removed Next's icon links; React still held them and the client-side Back to links crashed.
test("tab icon: switches the static icons off without removing them, and survives client-side navigation", async ({ page }) => {
  const errors = collectErrors(page);
  const pdf = readFileSync(path.resolve("e2e/fixtures/resume-fixture.pdf"));
  await page.route(/\.pdf(\?|$)/, (r) =>
    r.fulfill({ status: 200, body: pdf, headers: { "content-type": "application/pdf", "access-control-allow-origin": "*" } }),
  );
  await openIn(page, { reducedMotion: "no-preference" });
  await hydrated(page);
  await expect(page.locator('link[rel="tab-icon-off"]')).not.toHaveCount(0);
  await page.getByRole("link", { name: "View resume" }).click();
  await expect(page).toHaveURL(/\/resume\/?$/);
  await page.getByRole("link", { name: "Back to links" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Abhinesh Gangwar" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-tab-icon", "looping");
  expect(await iconLinks(page)).toEqual(["tab-icon-live"]);
  expect(errors).toEqual([]);
});

// The owner asked for no black background (2026-12-05): app/icon.svg drops its tile under either prefers-color-scheme
// (Safari ignores those rules and keeps the tile) and picks a mark colour for the strip; the frames follow it.
test("tab icon: no tile, and the mark colour follows the light/dark scheme, live", async ({ page }) => {
  await openIn(page, { colorScheme: "light", reducedMotion: "no-preference" });
  await expect(page.locator("html")).toHaveAttribute("data-tab-icon", "looping");
  // A hidden tab shows the fully drawn rest frame, so the pixels can be read without racing the loop.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.locator("html")).toHaveAttribute("data-tab-icon", "still");
  const pixels = () =>
    page.evaluate(async () => {
      const img = new Image();
      img.src = (document.getElementById("tab-icon-live") as HTMLLinkElement).href;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const x = c.getContext("2d")!;
      x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, 64, 64).data;
      const sum = [0, 0, 0];
      let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 250) continue; // the mark's solid pixels only
        sum[0] += d[i]; sum[1] += d[i + 1]; sum[2] += d[i + 2]; n++;
      }
      return { corners: [d[3], d[63 * 4 + 3], d[63 * 64 * 4 + 3], d[(64 * 64 - 1) * 4 + 3]], mark: sum.map((v) => Math.round(v / n)), n };
    });
  const near = (rgb: number[], hex: string) =>
    rgb.every((v, i) => Math.abs(v - parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16)) <= 6);
  const light = await pixels();
  expect(light.corners).toEqual([0, 0, 0, 0]);
  expect(light.n).toBeGreaterThan(150);
  expect(near(light.mark, "#2f54eb"), `light mark ${light.mark}`).toBe(true);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(async () => near((await pixels()).mark, "#86a2ff")).toBe(true);
  expect((await pixels()).corners).toEqual([0, 0, 0, 0]);
});

test("tab icon: reduced motion keeps the static icons and no loop", async ({ page }) => {
  await openIn(page, { reducedMotion: "reduce" });
  await expect(page.locator("html")).toHaveAttribute("data-tab-icon", "off");
  await expect(tabIcon(page)).toHaveCount(0);
  await expect(page.locator('link[rel~="icon"][type="image/svg+xml"]')).toHaveCount(1);
});

test("tab icon: a hidden tab and the Pause control both stop it fully drawn", async ({ page }) => {
  await openIn(page, { reducedMotion: "no-preference" });
  await hydrated(page);
  await expect(page.locator("html")).toHaveAttribute("data-tab-icon", "looping");
  const setHidden = (hidden: boolean) =>
    page.evaluate((h) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  const still = async () => {
    await expect(page.locator("html")).toHaveAttribute("data-tab-icon", "still");
    const first = await tabIcon(page).getAttribute("href");
    await page.waitForTimeout(500);
    expect(await tabIcon(page).getAttribute("href")).toBe(first);
    return first;
  };
  await setHidden(true);
  const full = await still();
  await setHidden(false);
  await expect(page.locator("html")).toHaveAttribute("data-tab-icon", "looping");
  await motionBtn(page).click();
  expect(await still()).toBe(full);
  await motionBtn(page).click();
  await expect(page.locator("html")).toHaveAttribute("data-tab-icon", "looping");
});
