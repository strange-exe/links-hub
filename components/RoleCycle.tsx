"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { getMotion, getReduce, serverMotion, serverReduce, setPref, subscribe, subscribeReduce } from "@/lib/prefs";

const HOLD_MS = 3200; // each phrase stays this long

const noSubscribe = () => () => {};

/** How many lines a phrase takes as laid out now. */
function lineCount(el: Element) {
  const range = document.createRange();
  range.selectNodeContents(el);
  return new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
}

/**
 * Every phrase must take the same number of lines, or a short one leaves an empty line under it in the box the
 * longest sets. That depends on the font that actually rendered (a fallback is wider) and on the phrases, so it is
 * measured, not guessed: if the phrases take different numbers of lines in the width they have, the slots get the
 * widest measure at which the shortest one also wraps to the longest one's line count (a binary search over the real
 * layout; `data-fit="even"` on .roles records it). The longest keeps its line count, so the box keeps its height and
 * nothing moves. If no such measure exists (large text on a phone: "Deploying full-stack applications." can't reach
 * the others' four lines), the full width stays and `data-fit="uneven"` lets the CSS put every phrase on the box's
 * last line, directly over Pause (globals.css, the narrow-column container query).
 */
function evenLines(roles: HTMLElement, slots: HTMLElement) {
  slots.style.removeProperty("max-width");
  delete roles.dataset.fit;
  const spans = [...slots.children];
  const counts = () => spans.map(lineCount);
  const full = counts();
  const k = Math.max(...full);
  if (Math.min(...full) === k) return;
  // The shortest gains lines as the measure narrows: find the widest measure where it reaches k.
  let lo = 0, hi = slots.getBoundingClientRect().width;
  while (hi - lo > 0.5) {
    const mid = (lo + hi) / 2;
    slots.style.maxWidth = `${mid}px`;
    if (Math.min(...counts()) >= k) lo = mid;
    else hi = mid;
  }
  slots.style.maxWidth = `${lo}px`;
  const even = counts();
  if (lo > 0 && even.every((n) => n === k)) roles.dataset.fit = "even";
  else {
    slots.style.removeProperty("max-width");
    roles.dataset.fit = "uneven";
  }
}

/**
 * The line under the role steps through the owner's phrases (lib/profile.ts `roles`), one every 3.2 s.
 * - WCAG 2.2.2: it moves for longer than 5 s, so it has its own Pause control beside it. The label names the action
 *   it will take (Pause, then Resume), so it carries no aria-pressed that would say the opposite. The choice is
 *   saved (the "motion" pref, lib/prefs.ts) and applies before paint on the next visit.
 * - Screen readers get every phrase once, as plain text; the changing copy is aria-hidden, so nothing is announced
 *   under the reader.
 * - Reduced motion: it never rotates, and the Pause control (globals.css) and the command menu's "Pause or resume the
 *   roles" are hidden. A hidden tab skips its turns.
 * - All phrases share one grid cell (globals.css), so the line keeps the size of the longest: no layout shift.
 *   Every phrase takes the same number of lines (`evenLines`, re-measured on resize and when fonts load), so none
 *   leaves an empty line. Pause has its own column beside the phrase's first line (globals.css); when the column is
 *   narrow for the text size (under 14rem, a container query, so only large text on a phone) it moves under the
 *   phrase, which then gets the full width. The fallback fonts are sized to wrap like the web fonts, so a late font
 *   swap re-measures to the same result and nothing moves.
 * - Without JavaScript the first phrase stands still and Pause, which would do nothing, is hidden (visibility, so its
 *   box is kept and it appears after hydration without moving anything). data-ready on .roles marks hydration.
 * - data-index and data-state on the line record what is shown and whether it runs, for tests.
 */
export default function RoleCycle({ roles }: { roles: string[] }) {
  const paused = useSyncExternalStore(subscribe, getMotion, serverMotion) === "paused";
  const reduce = useSyncExternalStore(subscribeReduce, getReduce, serverReduce);
  const ready = useSyncExternalStore(noSubscribe, () => true, () => false);
  const [{ on, out }, setShown] = useState({ on: 0, out: -1 });
  const running = ready && !paused && !reduce;
  const box = useRef<HTMLDivElement>(null);
  const slots = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = box.current, cell = slots.current;
    const row = el?.firstElementChild, tool = el?.querySelector(".tool");
    if (!el || !cell || !row || !tool) return;
    const fit = () => evenLines(el, cell);
    // How the phrases wrap changes with the row's width, Pause's width (its rem font follows the browser's text size)
    // and the fonts. Neither observed box depends on the slots' measure, so fitting never feeds back into the observer.
    const widths = new Map<Element, number>();
    const resize = new ResizeObserver((entries) => {
      let changed = false;
      for (const e of entries) {
        if (widths.get(e.target) !== e.contentRect.width) changed = true;
        widths.set(e.target, e.contentRect.width);
      }
      if (changed) fit();
    });
    resize.observe(row);
    resize.observe(tool);
    let live = true;
    const fonts = document.fonts;
    const onFonts = () => live && fit();
    fonts?.addEventListener("loadingdone", onFonts);
    fonts?.addEventListener("loadingerror", onFonts);
    fonts?.ready.then(onFonts);
    return () => {
      live = false;
      resize.disconnect();
      fonts?.removeEventListener("loadingdone", onFonts);
      fonts?.removeEventListener("loadingerror", onFonts);
    };
  }, [roles]);

  useEffect(() => {
    if (!running) return;
    let id = window.setTimeout(function turn() {
      if (!document.hidden) setShown((s) => ({ on: (s.on + 1) % roles.length, out: s.on }));
      id = window.setTimeout(turn, HOLD_MS);
    }, HOLD_MS);
    return () => window.clearTimeout(id);
  }, [running, roles.length]);

  return (
    <div className="roles" ref={box} data-ready={ready ? "" : undefined}>
      <div className="roles-row">
        <p className="cycle" data-index={on} data-state={running ? "running" : "still"}>
          <span className="sr-only">{roles.join(" ")}</span>
          <span className="slots" aria-hidden="true" ref={slots}>
            {roles.map((r, k) => (
              <span key={r} data-slot={k === on ? "on" : k === out ? "out" : "wait"}>
                {r}
              </span>
            ))}
          </span>
        </p>
        <button
          type="button"
          className="tool"
          data-state={paused ? "paused" : "running"}
          onClick={() => setPref("motion", paused ? "on" : "paused")}
        >
          {paused ? "Resume" : "Pause"}
          <span className="sr-only"> rotating roles</span>
        </button>
      </div>
    </div>
  );
}
