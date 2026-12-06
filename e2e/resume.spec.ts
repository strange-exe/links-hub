import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

// The live resume lives on the portfolio (portfolio.abhinesh.codes); tests serve a two-page fixture instead so
// they never hit the network.
const PDF_URL = "https://portfolio.abhinesh.codes/resume.pdf";
// Playwright runs from the project root (where playwright.config.ts lives). Both files come from
// scripts/gen-fixture-pdf.mjs: the two-page fixture has an https and a mailto link on page 1; the one-page hostile
// fixture has one https link next to javascript:, data:, ftp: and tel: links, plus a malformed-escape mailto.
const fixture = readFileSync(path.resolve("e2e/fixtures/resume-fixture.pdf"));
const hostile = readFileSync(path.resolve("e2e/fixtures/hostile-fixture.pdf"));

async function serveFixture(page: Page, body: Buffer = fixture, delayMs = 0) {
  await page.route(PDF_URL, async (route) => {
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    await route.fulfill({ status: 200, body, headers: { "content-type": "application/pdf", "access-control-allow-origin": "*" } });
  });
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
  });
  return errors;
}

const viewer = (page: Page) => page.locator(".viewer");
// Waits on the viewer's own ready state. 15 s: under full 3-engine parallel load, Firefox took up to ~13 s to
// compile the 1.3 MB pdf.js worker (alone it is ready in about 1 s), so the default 5 s produced false failures.
const expectReady = (page: Page) => expect(viewer(page)).toHaveAttribute("data-state", "ready", { timeout: 15_000 });

test("View resume opens the in-site viewer", async ({ page }) => {
  await serveFixture(page);
  await page.goto("/");
  await page.getByRole("link", { name: "View resume" }).click();
  await expect(page).toHaveURL(/\/resume\/$/);
  await expectReady(page);
});

test("renders every page, counts pages, exposes the text to assistive tech, no errors", async ({ page }) => {
  const errors = collectErrors(page);
  await serveFixture(page);
  await page.goto("/resume/");
  await expectReady(page);
  const canvases = page.locator("canvas.pdf-canvas");
  await expect(canvases).toHaveCount(2);
  await expect(canvases.nth(0)).toHaveAttribute("data-rendered", "true");
  await expect(canvases.nth(1)).toHaveAttribute("data-rendered", "true");
  // Real pixels, not a blank canvas: some pixel in the top half must be dark text.
  const inked = await canvases.nth(0).evaluate((c: HTMLCanvasElement) => {
    const ctx = c.getContext("2d")!;
    const { data } = ctx.getImageData(0, 0, c.width, Math.floor(c.height / 2));
    for (let i = 0; i < data.length; i += 4) if (data[i] < 100 && data[i + 3] > 200) return true;
    return false;
  });
  expect(inked).toBe(true);
  await expect(viewer(page)).toHaveAttribute("data-pages", "2");
  await expect(page.locator(".viewer-bar output").first()).toHaveText("Page 1 of 2");
  // Each page keeps an accessible caption, but the counter is shown once: in the toolbar (F10).
  const caption = page.locator(".pdf-page figcaption").nth(1);
  await expect(caption).toHaveText("Page 2 of 2");
  expect((await caption.boundingBox())!.width).toBeLessThanOrEqual(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ResumeAbhinesh-Gangwar-Resume.pdf");
  await expect(page.locator(".pdf-page .sr-only").first()).toContainText("Fixture resume");
  expect(errors).toEqual([]);
});

// F1/I1: the page is a canvas, so its links need real anchors placed over it.
test("PDF links are real links over the page, named from their text, placed right at every zoom", async ({ page, context }) => {
  await serveFixture(page);
  await context.route("https://example.com/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>ok</title>ok" }));
  await page.goto("/resume/");
  await expectReady(page);
  const sheet = page.locator(".pdf-page").first();
  const canvas = sheet.locator("canvas.pdf-canvas");
  await expect(canvas).toHaveAttribute("data-rendered", "true");
  const web = sheet.getByRole("link", { name: /^example\.com\/portfolio/ });
  const mail = sheet.getByRole("link", { name: "fixture@example.com", exact: true });
  await expect(web).toHaveAttribute("href", "https://example.com/portfolio");
  await expect(web).toHaveAttribute("rel", "noopener noreferrer");
  await expect(web).toHaveAttribute("target", "_blank");
  await expect(mail).toHaveAttribute("href", "mailto:fixture@example.com");
  await expect(mail).not.toHaveAttribute("target", /./);

  // The fixture's link box is at x 36-154 and y 725-738 (PDF points, y up) on a 595.92 x 842.88 page.
  const relBox = async () => {
    const c = (await canvas.boundingBox())!;
    const l = (await web.boundingBox())!;
    return [(l.x - c.x) / c.width, (l.y - c.y) / c.height, l.width / c.width, l.height / c.height];
  };
  const expected = [36 / 595.92, (842.88 - 738) / 842.88, 118 / 595.92, 13 / 842.88];
  const near = (got: number[]) => got.every((v, i) => Math.abs(v - expected[i]) < 0.01);
  expect(near(await relBox())).toBe(true);

  // Keyboard focus is visible on the white page in both themes (fixed blue ring, 5.9:1 on white). Checked before
  // any mouse click: after one, Firefox and WebKit treat a scripted focus as pointer focus (no :focus-visible).
  await page.keyboard.press("Shift");
  await web.focus();
  const ring = await web.evaluate((el) => ({ visible: el.matches(":focus-visible"), style: getComputedStyle(el).outlineStyle, color: getComputedStyle(el).outlineColor }));
  expect(ring).toEqual({ visible: true, style: "solid", color: "rgb(47, 84, 235)" });

  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.locator(".zoom-level")).toContainText("150%");
  await expect.poll(async () => near(await relBox())).toBe(true);

  // The words under a link are read once: as the link, not again in the page text beside it.
  const plain = await sheet.locator(".pdf-read > .sr-only").allTextContents();
  expect(plain.join(" ")).toContain("Fixture resume");
  expect(plain.join(" ")).not.toContain("example.com");

  // Clicking the spot on the page opens the link in a new tab without a reference back to the resume.
  await page.getByRole("button", { name: "Fit to width" }).click();
  const [popup] = await Promise.all([page.waitForEvent("popup"), web.click()]);
  await expect(popup).toHaveURL("https://example.com/portfolio");
  expect(await popup.evaluate(() => window.opener)).toBeNull();
});

test("the page text is selectable (pdf.js text layer), hidden from assistive tech to avoid a second reading", async ({ page }) => {
  await serveFixture(page);
  await page.goto("/resume/");
  await expectReady(page);
  const layer = page.locator(".pdf-page").first().locator(".pdf-text");
  await expect(layer).toHaveAttribute("aria-hidden", "true");
  await expect(layer).toHaveAttribute("data-rendered", "true");
  const words = layer.getByText("Fixture resume", { exact: true });
  // The selectable words sit over the drawn ones: inside the page, in its top quarter.
  const c = (await page.locator("canvas.pdf-canvas").first().boundingBox())!;
  const w = (await words.boundingBox())!;
  expect(w.x).toBeGreaterThan(c.x);
  expect(w.y).toBeGreaterThan(c.y);
  expect(w.y + w.height).toBeLessThan(c.y + c.height / 4);
  await words.selectText();
  expect(await page.evaluate(() => window.getSelection()!.toString())).toContain("Fixture resume");
});

test("only https, http and mailto links from the PDF become links; a one-page document has no page counter", async ({ page }) => {
  const errors = collectErrors(page);
  await serveFixture(page, hostile);
  await page.goto("/resume/");
  await expectReady(page);
  await expect(viewer(page)).toHaveAttribute("data-pages", "1");
  await expect(page.locator(".pdf-page a")).toHaveCount(2);
  await expect(page.getByRole("link", { name: /^Safe link/ })).toHaveAttribute("href", "https://example.com/safe");
  // A mailto whose percent escape is malformed (decodeURIComponent throws on it) is named as typed; the page loads.
  await expect(page.getByRole("link", { name: "x%E0%A4%A", exact: true })).toHaveAttribute("href", "mailto:x%E0%A4%A");
  for (const scheme of ["javascript:", "data:", "ftp:", "tel:"]) await expect(page.locator(`a[href^="${scheme}"]`)).toHaveCount(0);
  // The unsafe lines are still read as plain text.
  await expect(page.locator(".pdf-read")).toContainText("Script link");
  // F10: no "Page 1 of 1" anywhere.
  await expect(page.locator(".viewer-bar .readout")).toBeHidden();
  await expect(page.locator(".pdf-page figcaption")).toHaveCount(0);
  expect(errors).toEqual([]);
});

// A1: a native `disabled` on the focused button threw focus to <body> at 50% and 200%.
test("zoom buttons keep focus at their limits (aria-disabled, the press is ignored)", async ({ page }) => {
  await serveFixture(page);
  await page.goto("/resume/");
  await expectReady(page);
  const level = page.locator(".zoom-level");
  const zoomOut = page.getByRole("button", { name: "Zoom out" });
  await zoomOut.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(level).toContainText("50%");
  await expect(zoomOut).toHaveAttribute("aria-disabled", "true");
  await expect(zoomOut).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(level).toContainText("50%");
  await expect(zoomOut).toBeFocused();

  const zoomIn = page.getByRole("button", { name: "Zoom in" });
  await zoomIn.focus();
  await expect(zoomOut).toHaveAttribute("aria-disabled", "true");
  for (let i = 0; i < 6; i++) await page.keyboard.press("Enter");
  await expect(level).toContainText("200%");
  await expect(zoomIn).toHaveAttribute("aria-disabled", "true");
  await expect(zoomIn).toBeFocused();
  await expect(zoomOut).toHaveAttribute("aria-disabled", "false");
});

// P2: the skeleton once rendered 100% wide in the server HTML, then shrank to the page width (CLS 0.13-0.17).
// Whether that shift is seen depends on hydration losing the race to the first paint, so the deterministic check is
// the server HTML itself: with scripts off, the skeleton must already have the width the page will render at.
test("the server-rendered skeleton already has the final page width", async ({ browser, page }) => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 640 }]) {
    const noJs = await browser.newContext({ javaScriptEnabled: false, viewport });
    const html = await noJs.newPage();
    await html.goto("/resume/");
    const skeleton = (await html.locator(".pdf-skeleton").boundingBox())!;
    await noJs.close();

    await page.setViewportSize(viewport);
    await page.unrouteAll();
    await serveFixture(page);
    await page.goto("/resume/");
    await expectReady(page);
    const canvas = (await page.locator("canvas.pdf-canvas").first().boundingBox())!;
    expect(Math.abs(skeleton.width - canvas.width), `skeleton vs page width at ${viewport.width}px`).toBeLessThanOrEqual(1);
    expect(Math.abs(skeleton.x - canvas.x), `skeleton vs page left edge at ${viewport.width}px`).toBeLessThanOrEqual(1);
  }
});

// Review P3: the animation brief says nothing linear; the skeleton's shimmer ran on `linear`. It eases now.
test("the skeleton shimmer eases (never linear), and stops under reduced motion", async ({ browser }) => {
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    const noJs = await browser.newContext({ javaScriptEnabled: false, reducedMotion });
    const page = await noJs.newPage();
    await page.goto("/resume/");
    const anim = await page.locator(".pdf-skeleton").evaluate((el) => {
      const cs = getComputedStyle(el);
      return { name: cs.animationName, timing: cs.animationTimingFunction };
    });
    if (reducedMotion === "reduce") expect(anim.name).toBe("none");
    else {
      expect(anim.name).toBe("shimmer");
      expect(anim.timing).not.toMatch(/linear/);
    }
    await noJs.close();
  }
});

test("loading the resume doesn't shift the layout (CLS)", async ({ page }, info) => {
  test.skip(info.project.name !== "chromium", "layout-shift entries are Chromium-only");
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: number };
      w.__cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.unrouteAll();
    await serveFixture(page, fixture, 600);
    await page.goto("/resume/");
    await expectReady(page);
    await expect(page.locator("canvas.pdf-canvas").first()).toHaveAttribute("data-rendered", "true");
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    expect(cls, `CLS at ${viewport.width}px`).toBeLessThan(0.02);
  }
});

test("zoom buttons and keys change the page size and readout", async ({ page }) => {
  await serveFixture(page);
  await page.goto("/resume/");
  const canvas = page.locator("canvas.pdf-canvas").first();
  await expect(canvas).toHaveAttribute("data-rendered", "true");
  const w0 = (await canvas.boundingBox())!.width;
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.locator(".zoom-level")).toContainText("125%");
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBeGreaterThan(w0 * 1.2);
  // The keys need focus in the document or the zoom controls. WebKit (like Safari) doesn't focus a button on
  // click, so give the document region focus explicitly, as a visitor does by clicking the page.
  await page.getByRole("region", { name: "Resume, document" }).focus();
  await page.keyboard.press("0");
  await expect(page.locator(".zoom-level")).toContainText("100%");
  for (let i = 0; i < 3; i++) await page.keyboard.press("-");
  await expect(page.locator(".zoom-level")).toContainText("50%");
  await expect(page.getByRole("button", { name: "Zoom out" })).toBeDisabled();
  // Zooming never makes the page itself scroll sideways: only the viewer region does.
  await page.getByRole("button", { name: "Fit to width" }).click();
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Zoom in" }).click();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
});

test("zoom keys work only while the document or the zoom controls have focus (WCAG 2.1.4)", async ({ page }) => {
  await serveFixture(page);
  await page.goto("/resume/");
  await expectReady(page);
  const level = page.locator(".zoom-level");
  // Focus elsewhere (the back link): single-character keys must do nothing.
  await page.getByRole("link", { name: "Back to links" }).focus();
  await page.keyboard.press("+");
  await page.keyboard.press("-");
  await expect(level).toContainText("100%");
  // Focus on body (nothing focused): still nothing.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("+");
  await expect(level).toContainText("100%");
  // The document region: the keys zoom.
  const region = page.getByRole("region", { name: "Resume, document" });
  await expect(region).toHaveAttribute("aria-keyshortcuts", "+ - 0");
  // A click on the page gives the region focus in every engine (the on-page hint says "Click the page").
  await region.click({ position: { x: 40, y: 40 } });
  await expect(region).toBeFocused();
  await page.keyboard.press("+");
  await expect(level).toContainText("125%");
  await page.keyboard.press("0");
  await expect(level).toContainText("100%");
});

test("Download saves the PDF with a proper file name", async ({ page }) => {
  await serveFixture(page);
  await page.goto("/resume/");
  await expectReady(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download resume" }).click()]);
  expect(download.suggestedFilename()).toBe("Abhinesh-Gangwar-Resume.pdf");
  const saved = readFileSync((await download.path())!);
  expect(saved.subarray(0, 5).toString()).toBe("%PDF-");
});

test("load failure shows an error with a direct link, and Try again recovers", async ({ page }) => {
  let fail = true;
  await page.route(PDF_URL, (route) =>
    fail
      ? route.abort("failed")
      : route.fulfill({ status: 200, body: fixture, headers: { "content-type": "application/pdf", "access-control-allow-origin": "*" } }),
  );
  await page.goto("/resume/");
  // Scoped: Next.js also renders its own (empty) role="alert" route announcer.
  const alert = page.locator(".viewer-error");
  await expect(alert).toHaveAttribute("role", "alert");
  await expect(alert).toContainText("couldn't load the pdf");
  await expect(alert.getByRole("heading", { level: 2 })).toHaveText("The resume didn't load here");
  await expect(page.locator(".viewer-bar output").first()).toHaveText("Not loaded");
  await expect(alert.getByRole("link", { name: "Open the PDF" })).toHaveAttribute("href", PDF_URL);
  await expect(page.getByRole("button", { name: "Download resume" })).toBeDisabled();
  fail = false;
  await alert.getByRole("button", { name: "Try again" }).click();
  await expectReady(page);
});

test("back link returns to the links page", async ({ page }) => {
  await serveFixture(page);
  await page.goto("/resume/");
  await page.getByRole("link", { name: "Back to links" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Abhinesh Gangwar" })).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test(`viewer a11y (axe) ${scheme}`, async ({ page }, info) => {
    await serveFixture(page);
    await page.goto("/resume/");
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.reload();
    expect(await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches)).toBe(scheme === "dark");
    await expectReady(page);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    if (info.project.name === "chromium") {
      await page.screenshot({ path: `e2e/shots/resume-desktop-${scheme}.png`, animations: "disabled" });
    }
  });
}

test("phone: toolbar fits, every control keeps a name", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await serveFixture(page);
  await page.goto("/resume/");
  await expectReady(page);
  // Regression: the page once rendered 0 px wide on phones (fit width never measured).
  const canvas = page.locator("canvas.pdf-canvas").first();
  await expect(canvas).toHaveAttribute("data-rendered", "true");
  expect((await canvas.boundingBox())!.width).toBeGreaterThan(300);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
  for (const name of ["Back to links", "Zoom out", "Zoom in", "Fit to width", "Download resume"]) {
    await expect(page.getByRole(name === "Back to links" ? "link" : "button", { name })).toBeVisible();
  }
  // F11: the primary action keeps its word on phones, not just an icon.
  await expect(page.getByRole("button", { name: "Download resume" }).getByText("Download", { exact: true })).toBeVisible();
  // F2: an A4 page at phone width is too small to read, so the phone's own PDF viewer is offered first.
  const handoff = page.getByRole("link", { name: "Open PDF", exact: true });
  await expect(handoff).toBeVisible();
  await expect(handoff).toHaveAttribute("href", PDF_URL);
  expect((await handoff.boundingBox())!.y).toBeLessThan((await canvas.boundingBox())!.y);
  if (info.project.name === "chromium") await page.screenshot({ path: "e2e/shots/resume-mobile.png", animations: "disabled" });

  // Smallest supported width: the toolbar row must still fit without sideways scrolling.
  await page.setViewportSize({ width: 320, height: 640 });
  const tight = await page.evaluate(() => {
    const bar = document.querySelector(".viewer-bar")!;
    return [...bar.querySelectorAll("*")].some((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5);
  });
  expect(tight).toBe(false);
  await expect(page.getByRole("button", { name: "Download resume" }).getByText("Download", { exact: true })).toBeVisible();
});

test("desktop: no phone hand-off band; the toolbar stays put while the pages scroll", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await serveFixture(page);
  await page.goto("/resume/");
  await expectReady(page);
  await expect(page.getByRole("link", { name: "Open PDF", exact: true })).toBeHidden();
  // Only the viewer scrolls. Regression: page 2's screen-reader text, absolutely positioned outside the scroller,
  // once made the whole document 1364 px tall at 900 px, so the toolbar scrolled off with the window.
  await expect(page.locator("canvas.pdf-canvas").nth(1)).toHaveAttribute("data-rendered", "true");
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(900);
  const bar = page.locator(".viewer-bar");
  const y0 = (await bar.boundingBox())!.y;
  await page.locator(".viewer-scroll").evaluate((el) => el.scrollBy(0, 600));
  await expect.poll(async () => page.locator(".viewer-scroll").evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect((await bar.boundingBox())!.y).toBe(y0);
});

// R3: at 400% zoom (1280x1024 -> 320x256 CSS px) the fixed toolbar took 47% of the screen.
test("short screens: the toolbar scrolls away with the page instead of covering it", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 256 });
  await serveFixture(page);
  await page.goto("/resume/");
  await expectReady(page);
  await expect(page.locator("canvas.pdf-canvas").first()).toHaveAttribute("data-rendered", "true");
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect.poll(async () => {
    const b = (await page.locator(".viewer-bar").boundingBox())!;
    return b.y + b.height;
  }).toBeLessThanOrEqual(0);
  // The page counter still follows the page in view when the window, not the viewer, scrolls.
  await page.evaluate(() => document.querySelector('[data-page="2"]')!.scrollIntoView());
  await expect(page.locator(".viewer-bar output").first()).toHaveText("Page 2 of 2");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
});
