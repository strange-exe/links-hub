// npm run test:unit. The network the home page trains (lib/converge.ts): real, deterministic, and it converges.
import test from "node:test";
import assert from "node:assert/strict";
import { FIRST_SEED, FRAME_STEPS, N, SIZES, STEPS, TRAIN_MS, createRun, frameTarget, seedFor, summarize, trainAll } from "../lib/converge.ts";

test("the network is 4-7-8-6-3, trained on 24 samples for 160 steps", () => {
  assert.deepEqual([...SIZES], [4, 7, 8, 6, 3]);
  assert.equal(N, 24);
  assert.equal(STEPS, 160);
  const run = createRun(FIRST_SEED);
  assert.equal(run.W.length, 4);
  run.W.forEach((m, l) => {
    assert.equal(m.length, SIZES[l + 1]);
    for (const row of m) assert.equal(row.length, SIZES[l]);
  });
  assert.equal(run.X.length, N);
  for (const y of run.Y) assert.ok(y >= 0 && y < 3);
});

test("the same seed trains to the same numbers", () => {
  assert.deepEqual(trainAll(FIRST_SEED).history, trainAll(FIRST_SEED).history);
});

test("it converges: the loss falls to under a quarter of where it started", () => {
  const run = trainAll(FIRST_SEED);
  assert.equal(run.history.length, STEPS);
  assert.equal(run.step, STEPS);
  assert.ok(run.history.at(-1) < run.history[0] / 4, `loss ${run.history[0]} -> ${run.history.at(-1)}`);
});

test("training in chunks (one chunk per frame) gives the same result as training at once", () => {
  const chunked = createRun(FIRST_SEED);
  while (chunked.step < STEPS) chunked.train(Math.min(STEPS, chunked.step + 3));
  assert.deepEqual(chunked.history, trainAll(FIRST_SEED).history);
});

test("train(target) never runs past STEPS", () => {
  const run = createRun(FIRST_SEED);
  run.train(STEPS + 50);
  assert.equal(run.step, STEPS);
});

// Review P2: a late first frame (a busy main thread, a background tab) used to train every remaining step in one
// callback, one long task. A frame may now run at most FRAME_STEPS steps, and the run catches up over later frames.
test("a frame trains at most FRAME_STEPS steps, however late it comes", () => {
  assert.ok(FRAME_STEPS >= 1 && FRAME_STEPS <= 8, `FRAME_STEPS ${FRAME_STEPS}`);
  assert.equal(frameTarget(0, 4500), FRAME_STEPS, "a first frame 4.5 s late");
  assert.equal(frameTarget(0, 60_000), FRAME_STEPS);
  assert.equal(frameTarget(100, 60_000), 100 + FRAME_STEPS);
  assert.equal(frameTarget(STEPS - 1, 60_000), STEPS, "never past STEPS");
  assert.equal(frameTarget(10, 0), 10, "never goes backwards");
});

test("at 60 Hz and at 30 Hz the cap never binds: the run takes TRAIN_MS (about 4 s)", () => {
  assert.equal(TRAIN_MS, 4000);
  for (const hz of [60, 30]) {
    let step = 0, frames = 0, capped = 0;
    while (step < STEPS) {
      frames++;
      const free = Math.min(STEPS, Math.round(((frames * 1000) / hz / TRAIN_MS) * STEPS));
      const next = frameTarget(step, (frames * 1000) / hz);
      if (next < free) capped++;
      step = next;
    }
    const took = (frames * 1000) / hz;
    assert.equal(capped, 0, `${hz} Hz: the cap bound ${capped} times`);
    assert.ok(took >= TRAIN_MS - 50 && took <= TRAIN_MS + 50, `${hz} Hz took ${took} ms`);
  }
});

test("after a 4.5 s stall the run finishes in under a second more, FRAME_STEPS per frame", () => {
  let step = 0, frames = 0, longest = 0;
  for (let t = 4500; step < STEPS; t += 1000 / 60) {
    const next = frameTarget(step, t);
    longest = Math.max(longest, next - step);
    step = next;
    frames++;
  }
  assert.equal(longest, FRAME_STEPS);
  assert.ok((frames * 1000) / 60 < 1000, `${frames} frames to catch up`);
});

test("Retrain uses a new seed, so a new run draws a different network", () => {
  assert.equal(seedFor(0), FIRST_SEED);
  assert.notEqual(seedFor(1), seedFor(0));
  assert.notDeepEqual(trainAll(seedFor(1)).history, trainAll(seedFor(0)).history);
});

test("the caption numbers are computed from the run", () => {
  const run = trainAll(FIRST_SEED);
  const s = summarize(run);
  assert.equal(s.from, run.history[0].toFixed(2));
  assert.equal(s.to, run.history.at(-1).toFixed(3));
  assert.equal(s.steps, STEPS);
  assert.equal(s.total, N);
  assert.ok(Number.isInteger(s.correct) && s.correct >= 0 && s.correct <= N);
  assert.equal(s.text, `Loss went from ${s.from} to ${s.to} in ${STEPS} steps, and it now labels ${s.correct} of ${N} samples correctly.`);
  assert.equal(summarize(createRun(FIRST_SEED)), null, "no summary before training ends");
});

// Retrain keeps the previous sentence until the new one replaces it (components/Field.tsx), and the caption sets its
// digits in tabular figures, so the swap can't rewrap the caption only if every run's sentence has the same length.
test("every run's caption sentence has the same length, so a Retrain never rewraps the caption", () => {
  const lengths = new Set(Array.from({ length: 30 }, (_, n) => summarize(trainAll(seedFor(n))).text.length));
  assert.deepEqual([...lengths], [summarize(trainAll(FIRST_SEED)).text.length]);
});
