"use client";

import { useEffect, useRef, useState } from "react";
import { N, SIZES, STEPS, createRun, frameTarget, seedFor, summarize, type Run } from "@/lib/converge";

const CHUNK = 20; // steps per task when there is nothing to animate (reduced motion): a few ms each
const BUCKETS = 6; // weight-strength buckets per sign: 12 strokes per frame instead of 150

/**
 * Entrances (globals.css "motion") must never hold content back: if the animation clock hasn't advanced after two
 * frames (a cold start was measured stuck for 1-3 s), they are switched off with data-entrance="settled" so
 * everything sits at rest at once. data-entrance="play" when the clock runs.
 */
function useEntranceClock() {
  useEffect(() => {
    const root = document.documentElement;
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        const t = document.timeline?.currentTime;
        root.dataset.entrance = typeof t === "number" && t > 0 ? "play" : "settled";
      });
    });
    return () => cancelAnimationFrame(raf);
  }, []);
}

/**
 * Figure 1: a real network (lib/converge.ts) trains when the page opens and draws its real weights and loss curve.
 * - About 4 s (TRAIN_MS): each animation frame trains to where the clock says the run should be (under one step per
 *   frame at 60 Hz), but never more than FRAME_STEPS (lib/converge.ts `frameTarget`), so a late frame catches up over
 *   the next frames instead of training the rest of the run in one long task. Then every frame loop stops: nothing
 *   redraws until a resize, a theme change or Retrain.
 * - It runs whatever the saved "motion" pref says: that pref is the roles' Pause (WCAG 2.2.2 covers motion that
 *   lasts more than 5 s; this is one ~4 s run that stops, not a loop).
 * - Reduced motion: no animation. The run trains in short tasks off the frame loop and only the end state is
 *   drawn; reduced motion switched on mid-run finishes the same way.
 * - The canvases are decorative (aria-hidden). The caption is the text equivalent: what the network is, and the
 *   numbers of the run, computed (the first run's on the server at build time, from the same code). A Retrain keeps
 *   the previous numbers (aria-busy) until the new ones replace them, so the caption never changes height.
 * - Colours come from the --ink, --accent, --muted and --bg tokens, re-read on a theme change.
 * - data-state on the figure records the run for tests: training | done; data-run counts runs (0 on load). Both are
 *   React state, committed in the same render as the caption, so "done" never shows before the final numbers.
 * - Before any script runs, the head says only how long the run is ("160 steps"), never a finished run.
 */
export default function Field({ initialResult }: { initialResult: string }) {
  const fig = useRef<HTMLElement>(null);
  const net = useRef<HTMLCanvasElement>(null);
  const loss = useRef<HTMLCanvasElement>(null);
  const stepLabel = useRef<HTMLSpanElement>(null);
  const retrain = useRef<() => void>(() => {});
  const [result, setResult] = useState(initialResult);
  const [phase, setPhase] = useState<{ state?: "training" | "done"; run?: number }>({});
  // The result is announced only after a Retrain the visitor asked for, never on page load.
  const [announce, setAnnounce] = useState(false);
  useEntranceClock();

  useEffect(() => {
    const figure = fig.current, cv = net.current, lc = loss.current, label = stepLabel.current;
    const ctx = cv?.getContext("2d"), lx = lc?.getContext("2d");
    if (!figure || !cv || !lc || !label || !ctx || !lx) return;
    const root = document.documentElement;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const scheme = matchMedia("(prefers-color-scheme: dark)");

    let run: Run = createRun(seedFor(0));
    let runs = 0, raf = 0, timer = 0, t0 = 0, training = false;
    let ink = "22 22 22", accent = "#2f54eb", muted = "#5a5f69", bg = "#fcfcfd", mono = "monospace";
    const size = { w: 0, h: 0, lw: 0, lh: 0 };

    const readColours = () => {
      const cs = getComputedStyle(root);
      const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
      ink = v("--ink", ink); accent = v("--accent", accent); muted = v("--muted", muted); bg = v("--bg", bg);
      mono = getComputedStyle(label).fontFamily || mono;
    };
    // Backing stores follow the CSS box (DPR capped at 2); only resized when the box changed.
    const fit = () => {
      const d = Math.min(window.devicePixelRatio || 1, 2);
      const a = cv.getBoundingClientRect(), b = lc.getBoundingClientRect();
      size.w = a.width; size.h = a.height; size.lw = b.width; size.lh = b.height;
      for (const [c, x, r] of [[cv, ctx, a], [lc, lx, b]] as const) {
        const W = Math.round(r.width * d), H = Math.round(r.height * d);
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
        x.setTransform(d, 0, 0, d, 0, 0);
      }
    };

    const draw = () => {
      const { w, h, lw, lh } = size;
      ctx.clearRect(0, 0, w, h);
      const padX = 16, padY = 18, most = Math.max(...SIZES);
      const pos = SIZES.map((n, l) => Array.from({ length: n }, (_, i) => ({
        x: padX + ((w - padX * 2) * l) / (SIZES.length - 1),
        y: h / 2 + (i - (n - 1) / 2) * Math.min(48, (h - padY * 2) / (most - 1)),
      })));
      // Weights: positive in the accent, negative in ink; width and opacity by strength within the layer.
      const paths = Array.from({ length: BUCKETS * 2 }, () => new Path2D());
      run.W.forEach((m, l) => {
        let max = 0;
        for (const row of m) for (const wt of row) max = Math.max(max, Math.abs(wt));
        m.forEach((row, j) => row.forEach((wt, i) => {
          const k = Math.min(BUCKETS - 1, Math.floor((Math.abs(wt) / (max || 1)) * BUCKETS));
          const p = paths[(wt > 0 ? 0 : BUCKETS) + k], a = pos[l][i], b = pos[l + 1][j];
          p.moveTo(a.x, a.y); p.lineTo(b.x, b.y);
        }));
      });
      paths.forEach((p, n) => {
        const m = ((n % BUCKETS) + 0.5) / BUCKETS;
        ctx.lineWidth = 0.5 + m * 2.2;
        ctx.globalAlpha = 0.12 + m * 0.6;
        ctx.strokeStyle = n < BUCKETS ? accent : `rgb(${ink})`;
        ctx.stroke(p);
      });
      // Nodes: an ink ring on the page colour, filled with the accent by the first sample's activation.
      const acts = run.forward(run.X[0]);
      pos.forEach((col, l) => col.forEach((p, i) => {
        ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
        ctx.fillStyle = bg; ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = `rgb(${ink})`; ctx.stroke();
        ctx.globalAlpha = Math.min(1, Math.abs(acts[l][i]));
        ctx.fillStyle = accent;
        ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill();
      }));
      ctx.globalAlpha = 1;

      // Loss: step on x, loss on y from 0 (bottom) to the first value (top); a label at each end of the line.
      lx.clearRect(0, 0, lw, lh);
      lx.font = `400 11px ${mono}`;
      lx.fillStyle = muted;
      const hist = run.history;
      if (hist.length) {
        const top = hist[0], x1 = lw - 64, y0 = 22, y1 = lh - 6;
        lx.fillText(`loss ${top.toFixed(2)}`, 0, 12);
        lx.strokeStyle = accent; lx.lineWidth = 1.75; lx.beginPath();
        let ye = y1;
        hist.forEach((v, i) => {
          const x = (x1 * i) / (STEPS - 1), y = y0 + (1 - Math.min(v, top) / top) * (y1 - y0);
          ye = y;
          if (i) lx.lineTo(x, y); else lx.moveTo(x, y);
        });
        lx.stroke();
        lx.fillText(hist[hist.length - 1].toFixed(3), (x1 * (hist.length - 1)) / (STEPS - 1) + 8, Math.max(12, ye - 2));
      } else lx.fillText("loss", 0, 12);
      label.textContent = `step ${run.step} of ${STEPS}`;
    };

    const stop = () => {
      cancelAnimationFrame(raf); raf = 0;
      clearTimeout(timer); timer = 0;
    };
    // The caption and data-state="done" are set together, so React commits them in one render.
    const finish = () => {
      stop();
      draw();
      training = false;
      setResult(summarize(run)?.text ?? "");
      setPhase((p) => ({ ...p, state: "done" }));
    };
    // Reduced motion (or switched on mid-run): the rest of the run in short tasks, then the end state, once.
    const finishQuietly = () => {
      stop();
      const chunk = () => {
        run.train(run.step + CHUNK);
        if (run.step < STEPS) timer = window.setTimeout(chunk, 0);
        else finish();
      };
      chunk();
    };
    const frame = (now: number) => {
      run.train(frameTarget(run.step, now - t0));
      if (run.step >= STEPS) return finish();
      draw();
      raf = requestAnimationFrame(frame);
    };
    const start = (n: number) => {
      stop();
      run = createRun(seedFor(n));
      training = true;
      setPhase({ state: "training", run: n });
      if (reduce.matches) return finishQuietly();
      draw(); // step 0: the untrained network
      t0 = performance.now();
      raf = requestAnimationFrame(frame);
    };
    retrain.current = () => start(++runs);

    // Redraw (no frame loop) when the box or the colours change; a running loop picks changes up on its next frame.
    const redraw = () => { fit(); if (!raf) draw(); };
    const recolour = () => { readColours(); if (!raf) draw(); };
    const resize = new ResizeObserver(redraw);
    resize.observe(cv);
    resize.observe(lc);
    const theme = new MutationObserver(recolour);
    theme.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    scheme.addEventListener("change", recolour);
    const onReduce = () => { if (reduce.matches && training) finishQuietly(); };
    reduce.addEventListener("change", onReduce);

    readColours();
    fit();
    start(0);
    // The label font (JetBrains Mono) may arrive after the first draw: draw the loss labels again with it.
    let live = true;
    document.fonts?.ready.then(() => { if (live) recolour(); });
    return () => {
      live = false;
      stop();
      resize.disconnect();
      theme.disconnect();
      scheme.removeEventListener("change", recolour);
      reduce.removeEventListener("change", onReduce);
    };
  }, []);

  const [, h1, h2, h3] = SIZES;
  // A Retrain keeps the previous sentence on screen until the new one replaces it: emptying it moved everything under
  // the figure on phones ~4 s after the click, outside the input window (a layout shift). Every run's sentence has the
  // same length and its digits are tabular (globals.css), so the swap never rewraps. aria-busy holds the live region
  // until the new result is in, so the old one is never read as new.
  const retraining = phase.state === "training" && (phase.run ?? 0) > 0;
  return (
    <figure
      ref={fig}
      className="fig"
      aria-labelledby="fig-cap"
      data-testid="figure"
      data-state={phase.state}
      data-run={phase.run}
    >
      <div className="fig-head" aria-hidden="true">
        <b>Figure 1</b>
        <span className="fig-step" ref={stepLabel}>
          {`${STEPS} steps`}
        </span>
      </div>
      <div className="stage">
        <canvas ref={net} aria-hidden="true" data-testid="field" />
      </div>
      <canvas ref={loss} className="loss" aria-hidden="true" />
      <figcaption>
        <p id="fig-cap">
          A small network trains in your browser when this page opens: {SIZES[0]} inputs, three hidden layers of {h1},{" "}
          {h2} and {h3}, {SIZES[SIZES.length - 1]} outputs, on {N} samples.{" "}
          <span className="result" aria-live={announce ? "polite" : "off"} aria-busy={retraining || undefined}>
            {result}
          </span>
        </p>
        <button
          type="button"
          className="tool"
          onClick={() => {
            setAnnounce(true);
            retrain.current();
          }}
        >
          Retrain
        </button>
      </figcaption>
    </figure>
  );
}
