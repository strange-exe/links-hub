# Design: links.abhinesh.codes

## Brief

- **What:** a link-in-bio hub for Abhinesh Gangwar, at `links.abhinesh.codes`.
- **Audience:** recruiters and hiring engineers first, peers second.
- **Primary job:** get a recruiter to the resume (or an email) in one tap; then GitHub, LinkedIn, the portfolio.
- **Feeling:** exact, calm, a little technical. It must read as the same person as the portfolio (Geist, JetBrains
  Mono, one blue).
- **Constraints:** static export, mobile-first, WCAG 2.2 AA, initial JS within ~200 KB gzip.

## Theme: Converged (owner's pick, 2026-12-03, replaces Precision)

Of three "network as identity" directions rendered on the real content (`.claude/design/network-identity/`:
A. Forward pass, B. Converged, C. Weight matrix), the owner picked **B. Converged**. References (style traits only,
no identity): Ollama (square geometry, near-monochrome, light display type) and IBM Carbon (1 px rules, figure
captions, a grid that shows).

- **One idea:** the page is a paper's first page. The network is not a background any more: it is **Figure 1**, a
  real 4-7-8-6-3 network that trains in the browser when the page opens, converges in about 4 s and stops. Its
  caption states the real numbers. Everything around it is quiet.
- **Removed with Precision** (every perpetual loop): the travelling conic borders, the skills marquee, the command
  bar's typed text and caret, the status ping dot, the monogram's draw loop (brought back by the owner on
  2026-12-05, see Changelog), the featured tilt and the magnetic button, the dot grid, sheets, radii and shadows.
- **Added on the owner's request (2026-12-03, "cycle through roles and add a pause button but blend it with the
  styling"):** a rotating line of roles under the role sentence, with its own Pause control styled as a quiet
  `.tool` (the same look as Copy email and Retrain). The preview had dropped Pause; the owner's message wins.
- **Kept:** the command menu (Ctrl/Cmd+K, its four groups, touch Close, platform keycap), copy email, QR code, the
  three-way colour mode (now one Theme button in the footer), and every earlier accessibility and performance fix.

## Reading order

1. AG monogram (7 s draw loop), name in two lines, role sentence ("B.Tech CSE (AI & ML) at Graphic Era, Dehradun.")
2. Rotating roles line with its Pause / Resume tool in a column beside the phrase's first line; when the column is
   under 14rem (only large text on a phone) Pause sits under the phrase instead (every phrase takes the same number of
   lines; see Motion)
3. Status line (muted mono), then the proof sentence a step smaller (12 px muted mono, underlined links to the
   portfolio's #projects and #open-source; absent when `lib/stats.json` holds no valid stats)
4. **View resume** (solid `--cta` fill) and Email (1 px `--border`), then Copy email as a quiet tool, then the reply
   time ("Typically replies within a day.", 12 px muted mono, plain text) under them
5. **Figure 1**: head ("Figure 1", "step N of 160"; "160 steps" before scripts run), the network, the loss curve, the caption with its computed
   result, Retrain
6. Profile links in two groups (Work, Elsewhere; two columns once the column is 26rem wide, a container query)
7. Featured project (a label, an h3 title, the summary, the stack only for two or more items, Live demo and Source)
8. Skills as one sentence ("Abhinesh works with ...")
9. Footer: fine print and the portfolio link, then Theme, QR code and Commands as quiet tools

**≥ 1024 px:** two columns (1fr / 1.15fr, 72 px gap). The identity sits top left, Figure 1 spans the first two rows
on the right, the links and project sit under the identity, the footer runs full width. Below 1024 px it is one
column in DOM order; on a 390 × 844 phone View resume, Email and Copy email sit in the first viewport. The page is a
flex column that grows into spare height, so the footer ends at the bottom of a tall screen (F16).

**Deviation from the preview (F4):** the preview put Figure 1 second on phones, so GitHub is no longer in a phone's
first viewport (it was under Precision). The resume and email actions are, and links still come before the project.

## Tokens

Each token is written once in `globals.css` with both values, `var(--light-off, LIGHT) var(--dark-off, DARK)`;
dark mode flips the two switches and `color-scheme` (OS preference unless the saved theme is Light, or a saved
Dark). `light-dark()` is not used: it can't hold `--ink`'s bare RGB triple, which the canvas reads.

| Token | Light | Dark | Role |
|---|---|---|---|
| `--bg` | `#fcfcfd` | `#0c0d0f` | the page, dialogs, the toast |
| `--tint` | `#f0f1f3` | `#191b1f` | hover and selected fills (command menu, viewer buttons) |
| `--rule` | `#e2e4e8` | `#25282e` | decorative 1 px rules: section dividers, figure frame, link rows |
| `--border` | `#8d929b` | `#6c727d` | control boundaries (3:1): Email, dialogs, toast, tool underlines |
| `--text` | `#161616` | `#f2f3f5` | body, name, link names |
| `--muted` | `#5a5f69` | `#9399a4` | status, labels, handles, captions, tools |
| `--accent` / `--focus` / `--mark` | `#2f54eb` | `#86a2ff` | links' hover, Live demo and Source, focus ring, monogram, figure's positive weights and loss line |
| `--cta` / `--on-cta` | `#161616` / `#fcfcfd` | `#f2f3f5` / `#0c0d0f` | View resume, skip link, viewer Download |
| `--on-accent` | `#fcfcfd` | `#0c0d0f` | selected text |
| `--ink` | `22 22 22` | `242 243 245` | RGB of the figure's node rings and negative weights |

**Contrast** (computed from `globals.css` by `.claude/verify/converged/contrast.mjs`, which exits 1 on a failure;
the e2e suite re-checks the same pairs on the built site in both schemes):

| Pair | Needs | Light | Dark | Used for |
|---|---|---|---|---|
| `--text` on `--bg` | 4.5:1 | 17.65 | 17.51 | body, name, link names, figure rule |
| `--muted` on `--bg` | 4.5:1 | 6.25 | 6.79 | status, proof sentence and its links, labels, handles, captions, tools (Copy email, Pause, Retrain, footer), loss labels |
| `--accent` on `--bg` | 4.5:1 | 5.71 | 7.99 | Live demo / Source links, hovered link rows |
| `--on-cta` on `--cta` | 4.5:1 | 17.65 | 17.51 | View resume, skip link, viewer Download |
| `--on-accent` on `--accent` | 4.5:1 | 5.71 | 7.99 | selected text |
| `--text` on `--tint` | 4.5:1 | 16.01 | 15.53 | selected command, hovered viewer buttons |
| `--muted` on `--tint` | 4.5:1 | 5.67 | 6.02 | selected command's detail |
| `--border` on `--bg` | 3:1 | 3.05 | 4.02 | Email and viewer button boundaries, toast and dialog edges, tool underlines |
| `--accent` on `--tint` | 3:1 | 5.18 | 7.08 | selected command outline |
| `--cta` on `--bg` | 3:1 | 17.65 | 17.51 | View resume's edge |
| `--focus` on `--bg` | 3:1 | 5.71 | 7.99 | focus ring |
| `--focus` on `--tint` | 3:1 | 5.18 | 7.08 | focus ring on a hovered control |
| `--mark` on `--bg` | 3:1 | 5.71 | 7.99 | AG monogram (named graphic) |
| `--accent` on `--bg` | 3:1 | 5.71 | 7.99 | positive weights, loss line, node fills (figure, graphic) |
| `--ink` on `--bg` | 3:1 | 17.65 | 17.51 | node rings, strongest negative weights (figure, graphic) |

The selected command was first outlined in `--border`, which is 2.77:1 on light `--tint`; it uses the accent instead.

**Browser UI colour:** two `theme-color` metas (`#fcfcfd`, `#0c0d0f`) whose `media` switches with a manual theme
(`lib/prefs.ts`, `syncThemeColor`); their `content` never changes, so hydration never duplicates them.
`components/ThemeColorSync.tsx` re-applies the theme after a client-side navigation.

**Saved preferences:** `theme` is `light`, `dark` or absent (system); anything else reads as system. `motion` is
`paused` or absent, and pauses only the roles line (under Precision it paused every loop; the roles are now the only
loop). Decided 2026-12-03 (review): Figure 1 runs whatever `motion` says. It is not a loop: it trains once for about
4 s and stops, under the 5 s that WCAG 2.2.2 asks a pause for, and reduced motion still skips its animation.

## Type, space, shape

- **Families:** Geist for display and body, JetBrains Mono for labels, handles, status, buttons and tools (the
  portfolio's two fonts).
- **Fallback fonts (2026-12-04, review round 3 D):** until the web fonts arrive, or if they never do, the page is
  drawn in local fonts sized to wrap like them, so the swap moves nothing (it moved the actions row 52 px and the
  caption 21 px on 375/390 px phones, Chromium CLS 0.148). `globals.css` declares metric-matched `@font-face`
  faces (`size-adjust` plus ascent/descent/line-gap overrides): JetBrains Mono via Consolas, Menlo/DejaVu Sans Mono
  and Courier New (every mono glyph is 0.6 em, so the labels wrap exactly like it); Geist via Segoe UI (103%), Arial
  and its metric twins (102.4%) and Roboto (102.62%), each picked by sweeping 320-440 and 600-1920 px for the fewest
  rewrapped boxes. Geist is proportional, so a paragraph below the fold can still gain or lose a line at some widths
  (the test records those, never above the fold). Firefox only loads a fallback face after the web font before it
  fails or arrives, so it drew plain system fonts meanwhile; an inline script in `<head>` (`fallbackFontsScript` in
  `app/layout.tsx`, after the stylesheet, hashed into the CSP) loads the fallback faces before first paint. e2e:
  fonts delayed 1.2 s and blocked, at 320, 360, 375, 390, 414, 1024 and 1440 px, three engines, every box sampled
  each frame, Chromium layout-shift score under 0.001. Not testable here: macOS/iOS (Arial, Menlo) and Android
  (Roboto) fallbacks use published metrics, not measurements.
- **No late swap (2026-12-05, first CI run on Linux):** the e2e font tests failed on Ubuntu, where the Arial face
  resolves to its twin Liberation Sans: the tagline "Building AI tools and intelligent systems." took one line in the
  fallback and two in Geist at 1024 px (27 px move), and the caption gained a line at 390 px (21 px). Sweeping the Arial
  `size-adjust` in WSL (102.4-104.8%, and a capitals-only face via `unicode-range`) found no value that passes every
  width: from 102.8% the tagline wraps the other way without JavaScript at 390 px; below 103.6% the caption still moves.
  macOS (real Arial) has the same wraps. So both web fonts load with `font-display: optional` (`app/layout.tsx`): they
  are preloaded and used if ready within the browser's short block period (about 100 ms); a visit where they are later
  keeps the fallback throughout, and the next visit uses the cached web font. The fallback faces above still decide how
  that visit looks. Evidence: `.claude/verify/linux-fonts/` (sweeps, `optional-102.4.log`: 25/25 font tests in Linux
  Chromium).
- **Without JavaScript (2026-12-04, leftover 1):** the script can't run, so Firefox drew system fonts until the web
  fonts arrived, and the late swap moved the page: the caption 21 px at 320 px, the skills sentence 19 px at 1440 px
  (and 52 px at 360 px, which was Copy email's kept box wrapping; that box is gone without JavaScript, see Tools).
  `globals.css` adds two hidden one-letter runs, `body::before` (the Geist fallbacks) and `body::after` (the mono
  ones), which make every engine load the fallback faces from the first layout with no script (CSS Fonts 4 §4.8.1 lets
  fonts load only "when used"; MDN `font-display`). e2e: no JavaScript, web fonts 2.5 s late, 320/360/390/1440 px,
  three engines, no on-screen box moves at the swap; with the runs removed it fails in Firefox at 320 and 1440 px.
  **Known limit, measured** (`.claude/verify/fixes/leftovers/nojs-fonts-probe*.log`, Firefox, Windows, 3 runs): Firefox
  loads the faces in that first layout but applies them 25-110 ms after its first paint, so at 320 px (caption,
  21 px) and 1440 px (skills, 19 px) that one reflow still happens, now just after first paint instead of whenever the
  web fonts arrive; at 360 and 390 px nothing moves. No no-script way to load them before that layout was found:
  the faces are local(), so preload doesn't apply, and listing a fallback before Geist would stop Geist being used.
  The script stays for JavaScript visitors: the CSS runs alone left Firefox's first frames in system fonts there too.
- **Role sentence (C/D):** it is 23.9rem on one line in Geist, 24rem in the Segoe fallback and about 25.1rem in the
  Arial one, so a column between those widths wrapped it differently per font (WebKit at 414 px moved the page
  27 px at the swap). Under a 25.5rem column (container query, rem) it always takes two lines (a 22rem measure);
  wider, one. Visible change, in all three engines: phones narrower than about 440 px (428/430 px included) and
  desktops from 1024 to about 1090 px now show it on two lines.
- **"Graphic Era" never splits (2026-12-04, leftover 3):** `text-wrap: pretty` broke the sentence as "at Graphic /
  Era, Dehradun." in Chromium and WebKit at 390-414 and 1024 px, WebKit at 360 px with 175% text, and every engine at
  320 px with 200% text. `app/page.tsx` joins the university's name (`profile.university`) with no-break spaces built
  from the code point, so the two lines now read "B.Tech CSE (AI & ML) at / Graphic Era, Dehradun.". e2e: 320-1440 px
  at 100-200% text, three engines.
- **Large text (E):** the name is `min(var(--fs-display), 100cqi / 4.2)` (its longest word is 3.88-3.92 em), so with
  200% text on a 320 px phone it shrinks to its column instead of scrolling sideways or breaking inside "Abhinesh";
  at default text sizes the display size always wins. The figure's step counter is `min(15ch, 100%)` and wraps under
  the label when it must. e2e: 200% text at 320-404 px and 1024 px, no sideways scroll, each word on one line.
- **Scale:** 12 / 14 / 16 / 18 / 22 px and a display of clamp(48-80) px (`--fs-xs` to `--fs-display`, in rem so the
  browser's font size scales them). A test fails on any other rendered size. Display weight 300, tracking -0.04em
  (the comp's -0.045em is past the craft floor for 48 px); headings 500; body 400.
- **Space:** mostly multiples of 4 (4 / 8 / 12 / 16 / 20 / 24 / 28 / 32 / 40 / 56 / 64 / 72 px; 40 between page
  rows); 2 px steps appear inside small controls (the 22 px button padding) and the resume viewer keeps its own.
- **Shape:** square everywhere (no `border-radius` in main; a test checks), no shadows; depth is 1 px `--rule`
  lines and the `--tint` step. The viewer's white PDF page uses a `0 0 0 1px var(--rule)` ring, not a shadow.

## Figure 1 (`components/Field.tsx`, `lib/converge.ts`)

- **The model:** an MLP 4-7-8-6-3 with tanh hidden layers, softmax and cross-entropy, full-batch gradient descent
  with momentum (LR 0.02, momentum 0.9) on 24 seeded samples of three classes, 160 steps. A Park-Miller RNG makes it
  deterministic: seed 11 first (loss 1.27 to 0.028, 24 of 24 correct), then `11 + 97n` for the nth Retrain.
- **The caption is computed:** the first run's sentence is rendered at build time with the same code, so it is in
  the static HTML and the client's own run replaces it with identical text. Retrain announces the new result
  (`aria-live` polite after the first Retrain; off before, so the page load is quiet). During a Retrain the
  previous sentence stays, with `aria-busy="true"`, until the new one replaces it in the same render as "done"
  (2026-12-03: emptying it moved the links 21-42 px on phones ~4 s after the click). Every run's sentence has the
  same length (unit test) and the result uses tabular figures, so the swap never rewraps; the live step counter and
  loss labels show the run in progress.
- **Drawing:** the network on a canvas (`aria-hidden`; the figure is named by its caption), nodes as `--ink` rings
  filled by activation in `--accent`, weights as lines whose width and opacity follow |w| (positive `--accent`,
  negative `--ink`), batched into 12 `Path2D` buckets (6 strengths per sign) instead of ~150 strokes. A second
  canvas draws the loss curve with muted labels.
- **Timing:** about 4 s (`TRAIN_MS`): each animation frame trains to where the clock says the run should be (about
  0.7 steps a frame at 60 Hz), but at most 4 steps (`FRAME_STEPS`, `frameTarget` in `lib/converge.ts`), so a late
  frame (a busy main thread, a background tab) catches up over the next frames instead of training the rest of the
  run in one long task. Then `requestAnimationFrame` stops for good (`data-state` training then done; a test checks
  no frames run after). A theme change or resize redraws the last state without a new run.
- **State:** `data-state` and `data-run` are React state, committed in the same render as the caption, so "done"
  never shows before the final numbers (a test reads the caption at the moment "done" lands).
- **Head:** the step counter's box is 15ch wide (`min(15ch, 100%)`, so very large text wraps it under the label
  instead of scrolling the page) and right-aligned (tabular figures), so it never moves as the digits grow. Before scripts run it reads "160 steps", never a finished run that hasn't happened.
- **Reduced motion:** the network trains in 20-step `setTimeout` chunks and only the end state is drawn; switching
  reduced motion on mid-run finishes quietly.

## Motion

Animation brief: entrances ease out, exits ease in, interface feedback springs with a slight overshoot, nothing
linear (`--ease-out`, `--ease-in`, `--ease-spring`; the resume skeleton's shimmer, the one loading loop, uses
`--ease-in-out`).

- **Name entrance:** each line rises 12 px (0.8 s, ease-out, 60 ms apart). It only moves, never fades, so content
  never waits on a stalled animation clock; if the clock hasn't advanced two frames in, `data-entrance="settled"`
  drops it (F15).
- **Roles line (`components/RoleCycle.tsx`):** the owner's four phrases (the portfolio's tagline and its rotating
  roles) hold 3.2 s each. The leaving phrase fades and rises 0.35em (about 6 px) in 0.18 s (ease-in), the next one
  rises in from 0.35em below over 0.42 s (ease-out) after a 0.12 s beat. All phrases share one grid cell, so the line's box never changes (CLS 0).
  Screen readers get every phrase once in a visually hidden span; the moving copy is `aria-hidden`. It skips turns
  while the tab is hidden.
- **Pause (WCAG 2.2.2):** the line moves for more than 5 s, so it has its own control attached to it: a `.tool`
  (muted mono, 1 px `--border` underline, 32 px tall to sit on the text's line; on touch screens an invisible layer
  grows its hit area to 44 px tall without changing its look) whose label names the action, "Pause" or "Resume",
  plus a visually hidden " rotating roles". No `aria-pressed`. Placement (2026-12-03, replacing a 21rem container
  query whose 0.3rem of slack failed with WebKit's fallback font at 368 px): Pause has its own column beside the
  phrase's first line (`minmax(0, max-content) auto`), 6ch wide so Pause and Resume take the same room. An 8 px
  negative margin top and bottom keeps its 32 px box on the baseline but out of the row's height (2026-12-04: it
  reached a pixel above the first line, so the box was 54 or 55 px depending on the font and Firefox moved the page
  1 px at the swap); the box is always a whole number of lines. When the phrases would wrap to different numbers of
  lines, `RoleCycle` measures the real layout and
  narrows `.slots` to the widest measure at which every phrase takes the same number (`data-fit="even"`), so none
  leaves an empty line; the longest keeps its line count, so the box never changes height. With the web fonts that
  gives two lines and Pause beside them from 320 to about 430 px (1440 px: one line), and the same with the fonts
  blocked (e2e: 320, 360, 368, 375, 390 and 414 px, web and blocked fonts, three engines). If the line counts
  already match, nothing is narrowed (at 1440 px with default text nothing is; at 150% text the column narrows 478.6 to 405.2 px), and it re-measures on resize and on every font
  load, so a late font never leaves a stale measure.
  **Large text (2026-12-04, review round 3 A and B):** with 175-200% text on 320-382 px phones "Orchestrating" ran
  38-64 px under Pause, and at 150-200% the phrases could not share one line count beside Pause, so a short phrase
  sat over an empty line. Under a 14rem column (`@container roles`, in rem so it follows the text size: e.g. 130% at
  320 px, 175% below about 424 px, 200% below about 480 px) Pause moves under the phrase, flush left, and the phrase gets the full width.
  Decision (B), least bad of three: (1) letting the box follow the current phrase's height moves the status, the
  actions and everything under them every 3.2 s (layout shift, rejected); (2) a fixed box with the phrase at the top
  leaves the empty line between the phrase and Pause (the reported problem); (3) chosen: the full width lets
  `evenLines` give every phrase the same line count (measured: always possible from 100% to 200% text at 320-416 px,
  three engines, web and blocked fonts), and if a phrase set ever can't share one (`data-fit="uneven"`), every
  phrase sits on the box's last line, directly over Pause, so the spare line reads as space above the phrase, never
  a hole under it. e2e sweeps 100/130/150/175/200% text at 320-416 px in 8 px steps, web and blocked fonts, three
  engines: no phrase under Pause, no empty line under a phrase, the same line count beside Pause, Pause at most 8 px
  under the phrase (a mutant without the container query fails it: "phrase 1 runs 38 px under Pause" at 200%/320).
  Before hydration and without JavaScript, Pause is `visibility: hidden` (out of the accessibility tree, its box
  kept) and the first phrase stands still (`data-state="still"`); `.roles[data-ready]` shows it with a 0.3 s
  ease-out fade, without moving anything.
  The choice is saved (`motion=paused`) and read before paint, so a paused line never moves on the next visit. The
  command menu's "Pause or resume the roles" does the same.
- **Buttons:** `.btn` presses to 0.97 (ease-in, 80 ms) and springs back (0.28 s, `--ease-spring`); tools and link
  rows change colour over 0.2 s.
- **Reduced motion:** no entrance, no transitions, the roles hold still and their Pause control and the command
  menu's "Pause or resume the roles" are hidden (there is nothing to pause); Figure 1 shows its trained end state.
- **No perpetual animation:** after about 4 s the only thing that moves is the roles line, and only until paused. A
  test fails on any infinite CSS animation or on the removed keyframes.

## Command menu, tools, toast

- **Command menu (Ctrl/Cmd+K or the footer's Commands):** native `<dialog>` + APG combobox and grouped listbox: 17
  commands (Open: resume, the featured project's demo and source, and "Open source work" (the portfolio's
  `#open-source` section on portfolio.abhinesh.codes); Profiles: six; Actions: email, copy email, QR code; Display:
  three themes and "Pause or resume the roles", left out under reduced motion, so 16 there). A featured project
  without a live demo drops one Open command. The selected option is the `--tint` fill with a 1 px accent outline. Touch screens
  get a Close button in place of the Esc keycap; the keycap shows Command on Apple devices, Ctrl elsewhere.
- **Tools:** Copy email (identity), Retrain (figure), Pause (roles), Theme, QR code and Commands (footer) all share
  `.tool`: muted mono text with a 1 px underline that darkens on hover. They are secondary on purpose; View resume
  and Email stay the only buttons. They only work with JavaScript, so until React hydrates
  (`components/HydrationMark.tsx` sets `<html data-hydrated>`; Pause waits for `.roles[data-ready]`) they are
  `visibility: hidden`: out of the accessibility tree and invisible without JavaScript, with their boxes kept, so they
  appear without moving anything (review round 3 F; e2e at 320/390/1440 px without JavaScript and across hydration).
  With JavaScript off for good, `@media (scripting: none)` removes them (`display: none`; 2026-12-04, leftover 2): a
  kept box there was only empty space, 52 px under Email at 320 px where Copy email wraps to its own line. That media
  feature never matches a page that is still loading its scripts, so hydration still moves nothing; browsers without
  it keep the boxes. Measured: no-JS `.ctas` at 320 px 100 px tall before, 48 px (the buttons alone) after; the
  hydrated layout is unchanged. Without JavaScript Pause takes no room either, so the first phrase uses the full width.
- **Toast:** a fixed live region at the bottom of the viewport, so copy feedback never moves the page.

## Resume viewer (`/resume/`)

Untouched by Converged except the shared tokens: `--hair` became `--rule`, `--surface` became `--bg`, `--raised`
became `--tint`, radii went to 0 and the page shadow became a `--rule` ring.

- PDF.js 6.4 renders the live `https://portfolio.abhinesh.codes/resume.pdf` (CORS `*`) into canvases inside a custom viewer,
  lazy-loaded on that route only (library ~135 KB gzip, worker ~376 KB gzip).
- **Chrome:** a toolbar with a "Links" back button, the title "Resume" with the file name in muted mono, a
  sentence-case readout ("Page 1 of 2"), a zoom group, and a solid Download button (`--cta`).
- **States:** loading (one skeleton page, readout "Loading"), error (heading, Open the PDF and Try again; readout
  "Not loaded"), ready.
- **Controls:** zoom out/in/fit, a Download that saves a real file (blob from the loaded bytes), back to links, Open
  the original PDF. The `-` `+` `0` keys work only while the document region or the zoom group has focus (WCAG 2.1.4).
- **Page layers:** each page holds the canvas (`aria-hidden`), pdf.js's text layer (selectable) and a reading layer
  with the page text in reading order and every PDF link as a real `<a>`. Links allow only `https:`, `http:` and
  `mailto:` (`lib/pdf-links.ts`) and open with `rel="noopener noreferrer"`.
- **Accessibility:** the counter and zoom level use `output` with `aria-live`; zoom buttons at a limit use
  `aria-disabled`; on phones the back button is icon-only (named) and a hand-off to the phone's PDF viewer leads.

## Decisions log

- 2026-10-12: Theme Terminal + Orbit mix; URL `links.abhinesh.codes`. Then Aurora Glass (portfolio palette and mono),
  the resume viewer (PDF.js), and Aceternity-style effects reimplemented without their dependencies.
- 2026-10-14: Audit; quick wins only (cold-start fix, six-step type scale, quieter toolbar, pointer tilt).
- 2026-10-15: Redesign to **Signal** (graphite + electric blue, Geist, the training-network background); the owner
  chose electric blue for everything and "training a network" as the background.
- 2026-10-21: Redesign to **Precision** (Linear / Vercel / Raycast traits): sheets, command bar and menu, dot grid.
- 2026-12-03: Impeccable audit and critique fixes (resume viewer layers, command menu groups, rem type, one palette
  source, theme-color sync, entrances that never hold content back, footer anchored on tall screens, idle canvas).
- 2026-12-03: Redesign to **Converged** (owner's pick of three "network as identity" previews, see Theme), plus the
  owner's roles line with a blended Pause. Removed: every perpetual loop, sheets, radii, shadows, the dot grid,
  `components/PointerFx.tsx`, the command bar's typing, the skills marquee (now a sentence). Moved: theme and QR to
  the footer. Brand assets moved to the Converged dark tokens: `app/icon.svg` and `scripts/gen-images.mjs`
  (`#0c0d0f` / `#f2f3f5` / `#86a2ff`, Geist 300). The PNG outputs (`apple-icon.png`, `favicon.ico`,
  `opengraph-image.png`) were not regenerated: `npm run images` loads Google Fonts over the network.
- 2026-12-04: Review round 3 fixes: Pause moves under the phrase in a column under 14rem (A), the narrow-column
  line-count decision (B, see Motion), metric-matched fallback fonts plus Firefox's early load (C, D), the role
  sentence's two-line rule under 25.5rem, Pause out of the roles row's height, the name sized to its column and the
  counter allowed to wrap at 200% text (E), the JavaScript-only tools hidden until hydration (F).
- 2026-12-04: Leftovers: fallback faces loaded without JavaScript (hidden `body::before/::after` runs; Firefox's
  25-110 ms post-paint reflow is a recorded limit), the scripted tools take no space under `scripting: none`, and
  "Graphic Era" kept on one line.
- 2026-12-05: Animated tab icon, at the owner's request ("can we have an animated tab icon? like i had previously
  on the links AG icon animation loop?", both sites). The one loop since the Converged redesign, and it is only in
  the tab strip: `public/tab-icon.js` redraws `app/icon.svg` on the old monogram's 7 s timing (draw 1.6 s, hold,
  erase 1 s, a blank beat) as PNG frames at 15 fps. It is off under reduced motion, still (fully drawn) in a
  hidden tab and under Pause, and leaves Next's icon links in place with their rel switched off (removing them
  crashed the client-side Back to links). Safari ignores scripted favicons and keeps the static icon. The same
  file ships on the portfolio.
- 2026-12-05: No black background on the tab icon (owner: "get rid of the black background on the icons"). No single
  mark colour reaches 3:1 on both light and dark tab strips (best about 2.7:1), so `app/icon.svg` keeps the tile by
  default and hides it inside its light and dark `prefers-color-scheme` rules, with a `#2f54eb` mark on light strips
  and `#86a2ff` on dark ones. Chrome, Edge and Firefox apply the rules; Safari ignores them and keeps the tile. The
  animated frames read the same resolved colours. `favicon.ico` and `apple-icon.png` keep the tile (fallbacks; iOS
  needs an opaque square).
- 2026-12-05: The on-page monogram loops again (owner: "initials were being animated in a loop on links site, but now
  it doesn't"; confirmed they meant the AG on the page). Restored from before the Converged redesign (`2593846^`): the
  same `Monogram.tsx` clock guard, the same `ag-loop` keyframes and timing (draw 1.6 s, hold, erase 1 s, beat; 7 s), and
  the same tests. Off under reduced motion, fully drawn on a stalled clock, and stopped fully drawn by Pause, which
  now pauses the roles, the monogram and the tab icon together.
- 2026-12-06: The portfolio moved to `portfolio.abhinesh.codes`; the apex `abhinesh.codes` became a separate hub that
  301-redirects old portfolio paths with no CORS header, which broke the viewer's cross-origin fetch. The resume, the
  CSP `connect-src`, the featured-project sync and the Portfolio and footer links now use the subdomain directly.
  The longer handle (173 px) didn't fit a 230 px desktop link column, so a link row may now wrap its handle under the
  name (still right-aligned, row still 48 px) rather than clip it; the footer host may break after `portfolio.` at
  200% text on 320 px.
- 2026-12-07: Proof sentence under the status line (L1; owner: "Yes, add it"). It reads like "29 projects, 26 with
  live demos. 10 pull requests merged upstream.", and each clause links to the portfolio section that shows the work
  (`portfolio.abhinesh.codes/#projects`, `/#open-source`). The numbers are the portfolio's `site.json` `stats`,
  copied into `lib/stats.json` by `scripts/sync-portfolio.mjs`. The script checks that every count is a non-negative
  whole number and that the counts agree with each other, and it throws on a bad feed. While the live `site.json`
  has no `stats`, it keeps the file and logs a warning. `lib/proof.ts` words the clauses at build time: plurals,
  a zero clause left out, open pull requests never counted, and no sentence at all for missing or invalid stats.
  It is plain HTML in the server component: no client JS (route JS 193,164 B gzip before and after; the inline RSC
  payload grows about 100 B gzip). Placed between the status and the actions: View resume, Email and Copy email
  move down 42 px on a 390 x 844 phone and stay in the first viewport (414 px to spare). Type stays on the
  scale (12 px), colours on existing tokens (`--muted`, `--accent` on hover). `lastPush` is not copied: the page
  doesn't show it, and copying it would redeploy this site after every push to any repo.
- 2026-12-10: Reply time under the contact actions (B3; owner: "something like typically answers with in a day").
  It reads "Typically replies within a day." and is `replyTime` in `lib/profile.ts`: its own export, not a field of
  `profile`, because client components import `profile` and a field would ship the string in their JS. It is a
  `<p class="reply">` right after `.ctas` in the server component: placed under View resume, Email and Copy email, so
  it never moves them (they stay in the 390 x 844 first viewport, and so does the line). Type on the scale (12 px,
  the proof sentence's mono), colour `--muted`, no link and no motion. Route JS 189,151 B gzip before and after (the
  9 `/_next/static` scripts `out/index.html` loads, gzip level 9), and the string is in no static JS file. e2e: text
  from `lib/profile.ts`, DOM order after `.ctas`, below it on screen, 12 px, status colour and font, first viewport
  at 390 x 844 and 1440 x 900, and present without JavaScript, in all three engines.
- 2026-12-31: Own 404 page (`app/not-found.tsx`, exported as `out/404.html`, which Cloudflare serves with a 404 status
  for unknown paths). Next's built-in page drew pure black and white in system-ui, ignored a saved theme and had no
  way home. Now it renders in the root layout (fonts, tokens, the pre-paint theme script): the mono label "404", the
  heading "Page not found" in the name's display type, one muted sentence ("Nothing lives at this address. The links,
  the resume and email are one step back.") and View resume's solid button, "Back to links": `next/link` to `/`
  without prefetch, like the viewer's back button (an `<a href="/">` in the HTML, so it works without JavaScript). No
  new inline script, so the CSP is unchanged (no violations, e2e). e2e: 404 status, tokens and fonts in both schemes,
  a saved theme over the system one, axe, the way home, and no JavaScript at 320 px.
