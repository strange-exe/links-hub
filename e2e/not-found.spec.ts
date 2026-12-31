import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Unknown paths get out/404.html with a 404 status (Cloudflare's not_found_handling "404-page"; scripts/serve-out.mjs
// does the same). The page is the site's own (app/not-found.tsx): its tokens, fonts and saved theme, and a way home.
// Before it, Next's built-in page drew pure #000/#fff in system-ui and ignored a saved theme.
const MISSING = "/no-such-page/";
const TOKENS = {
  light: { bg: "rgb(252, 252, 253)", text: "rgb(22, 22, 22)" },
  dark: { bg: "rgb(12, 13, 15)", text: "rgb(242, 243, 245)" },
};

const look = (page: Page) =>
  page.evaluate(() => {
    const body = getComputedStyle(document.body);
    const h1 = document.querySelector("h1");
    return {
      bg: body.backgroundColor,
      text: body.color,
      font: body.fontFamily,
      heading: h1 ? getComputedStyle(h1).fontFamily : "",
    };
  });

test("unknown paths return 404 with the site's own page and a link home", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("response", (r) => r.status() >= 400 && !r.url().endsWith(MISSING) && errors.push(`${r.status()} ${r.url()}`));
  const res = await page.goto(MISSING);
  expect(res?.status()).toBe(404);
  await expect(page).toHaveTitle(/^Page not found · /);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  const home = page.getByRole("main").getByRole("link", { name: "Back to links" });
  await expect(home).toHaveAttribute("href", "/");
  await home.click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: "View resume" })).toBeVisible();
  await expect(page.getByTestId("figure")).toHaveAttribute("data-state", /training|done/); // the home page is live
  expect(errors).toEqual([]);
});

for (const scheme of ["light", "dark"] as const)
  test(`404 page uses the site's tokens and fonts (${scheme} system scheme) and passes axe`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto(MISSING);
    const got = await look(page);
    expect({ bg: got.bg, text: got.text }).toEqual(TOKENS[scheme]);
    expect(got.font).toMatch(/^"?Geist"?,/);
    expect(got.heading).toMatch(/^"?Geist"?,/);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

test("404 page follows a saved theme over the system scheme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.goto(MISSING);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect((await look(page)).bg).toBe(TOKENS.dark.bg);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.evaluate(() => localStorage.setItem("theme", "light"));
  await page.reload();
  expect((await look(page)).bg).toBe(TOKENS.light.bg);
});

test("404 page works as plain HTML without JavaScript", async ({ browser }) => {
  const noJs = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 640 } });
  const page = await noJs.newPage();
  const res = await page.goto(MISSING);
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  await expect(page.getByRole("link", { name: "Back to links" })).toHaveAttribute("href", "/");
  expect((await look(page)).bg).toBe(TOKENS.light.bg);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  await noJs.close();
});
