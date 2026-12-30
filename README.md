# links.abhinesh.codes

Link hub for Abhinesh Gangwar, in the "Converged" style: one continuous page with square geometry, 1 px rules,
light display type and one blue. Its one moment is Figure 1, a small neural network that really trains in the
browser when the page opens and then stops. It's built with Next.js and exported as static files, so any static
host can serve it.

## Features

- Resume-first layout for recruiters: View resume, Email and Copy email under the name, then grouped profile links
  and the featured project
- Figure 1: a real 4-7-8-6-3 network (tanh, softmax, gradient descent with momentum, [`lib/converge.ts`](lib/converge.ts))
  trains on a toy task in about 4 s, draws its real weights and loss curve, and stops; Retrain runs it again on a new
  seed. The caption's numbers are computed (the first run's at build time). Reduced motion draws the trained end state
  with no animation.
- A rotating line of the owner's own phrases under the role, with its own Pause control (WCAG 2.2.2); the choice is saved
- Custom resume viewer at `/resume/`: PDF.js renders the live PDF from portfolio.abhinesh.codes, with a page counter, zoom
  (buttons, plus `-` `+` `0` while the document has focus), a real download, and loading and error states. PDF.js loads only on that page.
- Command menu (Ctrl/Cmd+K or the footer's Commands button): an accessible dialog with a searchable list of every
  link and action
- Light and dark mode that follows the system, with a saved manual override (the footer's Theme button) and no flash on load
- Copy-email button with success and failure feedback, and a QR code in a native `<dialog>`
- Open Graph image, favicon set, and `Person` JSON-LD with `sameAs`

## Editing content

All text and links live in [`lib/profile.ts`](lib/profile.ts). Design tokens and decisions are in [`design.md`](design.md).

Two things follow the portfolio instead, so they never need editing here:
- **Featured project:** the first project pinned on portfolio.abhinesh.codes (choose it at
  `portfolio.abhinesh.codes/pick/`).
  [`sync-portfolio.yml`](.github/workflows/sync-portfolio.yml) copies it into [`lib/featured.json`](lib/featured.json)
  every hour and commits when it changed, which redeploys the site. Run it now from the Actions tab
  (Sync portfolio, Run workflow), or locally with `npm run sync`.
- **Proof sentence:** the counts under the status line ("N projects, N with live demos. N pull requests merged
  upstream.", with a zero clause left out) come from the portfolio's `site.json` `stats` block. The same sync copies them into
  [`lib/stats.json`](lib/stats.json), checking that each one is a non-negative whole number. When `stats` is missing, it
  keeps the file and logs a warning. The page shows no sentence when the file holds no valid stats.
- **Resume:** the viewer loads `portfolio.abhinesh.codes/resume.pdf`, which the portfolio's build prints. (The apex
  `abhinesh.codes` is a separate hub; its redirects carry no CORS header, so the viewer can't load the PDF through it.)

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Generates `public/qr.svg`, copies the PDF.js worker and fonts to `public/pdfjs/<version>/`, minifies `public/tab-icon.js` to a content-hashed `public/assets/<hash>.js`, then exports the site to `out/` (without the readable `tab-icon.js`) and writes `out/_headers` |
| `npm run preview` | Serves `out/` at http://127.0.0.1:4173 |
| `npm run lint` / `npm run typecheck` | ESLint (Next.js core-web-vitals + TypeScript) and `tsc` |
| `npm run test:e2e` | Playwright against the built `out/` in Chromium, Firefox and WebKit (run `build` first) |
| `npm run test:unit` | Node tests for the portfolio sync, the proof sentence, the PDF link rules and the figure's network (`scripts/*.test.mjs`) |
| `npm run sync` | Copies the portfolio's pinned project into `lib/featured.json` and its stats into `lib/stats.json` (needs the network) |
| `npm run check` | All of the above, in CI order |
| `npm run images` | Regenerates `app/apple-icon.png`, `app/favicon.ico` and `app/opengraph-image.png` |

First-time test setup: `npx playwright install chromium firefox webkit`. The suite serves `out/` on port 4174, so
it runs alongside `npm run preview` (4173); set `E2E_PORT` if 4174 is taken. GitHub Actions runs the full `check` list on every push.

## Tests

`e2e/site.spec.ts` covers:

- **Layout:** desktop 1440 and mobile 390, light and dark. View resume, Email and Copy email sit above the fold, with no overflow (also at 320 px) and no console or network errors.
- **Accessibility:** axe (WCAG 2.2 AA) and token contrast.
- **Favicon:** the declared icons are fetched and their bytes checked.
- **Figure:** training then done in about 4 s, computed caption numbers (also in the static HTML), no animation frames after it finishes, Retrain, reduced motion, no layout shift.
- **Motion:** no perpetual animation, the rotating roles and their Pause (persistence, old saved values), reduced motion.
- **Interactions:** the footer's Theme button and theme-color, copy-email success and failure, QR dialog focus handling, the command menu (keys, filtering, empty state, focus return, actions, axe), keyboard order, and the JSON-LD.

## Deploying

Deployed as a Cloudflare Workers static-assets site (no Worker script, no OpenNext). In Workers Builds:

- **Build command:** `npm run build`, not `npm run check`. This exports to `out/` and writes `out/_headers` with
  security headers, a hash-based Content Security Policy and caching rules. The Cloudflare build image has no
  Playwright browsers, so the tests run in GitHub Actions instead (`.github/workflows/ci.yml`).
- **Deploy command:** `npx wrangler deploy`. It reads `wrangler.jsonc` and uploads `out/` as static assets.

Because `wrangler.jsonc` exists, `wrangler deploy` skips its automatic framework setup. Without it, that setup
assumed a server-rendered Next.js app and failed. `out/` also works on any other static host; `_headers` is
Cloudflare/Netlify syntax.

## Stack

Next.js 16.4 (`output: "export"`), React 19.3, TypeScript 5.9, Playwright 1.64.
