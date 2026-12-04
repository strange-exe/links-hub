// The network the home page trains (components/Field.tsx draws it). Pure maths, no DOM, so the server can run the
// same training at build time for the caption's real text, and node --test can check it (scripts/converge.test.mjs).
//
// A real 4-7-8-6-3 multilayer perceptron: tanh hidden layers, a softmax output, cross-entropy loss, full-batch
// gradient descent with momentum. The toy task: 24 random points in 4-D, each labelled by a hidden linear "teacher"
// (the argmax of three random linear scores). Seeded, so a seed always trains to the same numbers in one engine.

export const SIZES = [4, 7, 8, 6, 3] as const;
export const N = 24;
export const STEPS = 160;
export const LR = 0.02;
export const MOMENTUM = 0.9;
export const FIRST_SEED = 11;

/** How long a run takes in the browser when frames arrive on time (components/Field.tsx). */
export const TRAIN_MS = 4000;
/** At most this many steps in one animation frame (each step is a fraction of a millisecond). At 60 Hz a frame needs
 *  about 0.7 steps and at 30 Hz about 1.3, so the cap never binds on time; it only stops a late frame (a busy main
 *  thread, a background tab) from training the whole rest of the run in one long task. */
export const FRAME_STEPS = 4;

/** The step a frame should train to: where the clock says the run should be, but at most FRAME_STEPS further. */
export function frameTarget(step: number, elapsedMs: number) {
  const due = Math.min(STEPS, Math.round((elapsedMs / TRAIN_MS) * STEPS));
  return Math.max(step, Math.min(due, step + FRAME_STEPS));
}

/** The seed for the n-th run: 0 is the run on page load, then one per Retrain. */
export const seedFor = (n: number) => FIRST_SEED + n * 97;

type Matrix = number[][];

export type Run = {
  W: Matrix[]; // W[l][j][i]: from node i in layer l to node j in layer l + 1
  B: number[][];
  X: number[][];
  Y: number[];
  history: number[]; // mean loss of each finished step
  step: number;
  forward: (x: number[]) => number[][]; // every layer's activations, input first
  train: (target: number) => void; // run steps until `step` reaches target (capped at STEPS)
};

export function createRun(seed: number): Run {
  // Park-Miller minimal standard generator, as in the design preview.
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(2 * Math.PI * rand());

  const W: Matrix[] = [];
  const B: number[][] = [];
  const VW: Matrix[] = [];
  const VB: number[][] = [];
  for (let l = 0; l < SIZES.length - 1; l++) {
    const a = SIZES[l], b = SIZES[l + 1], sd = Math.sqrt(1 / a);
    W.push(Array.from({ length: b }, () => Array.from({ length: a }, () => gauss() * sd)));
    B.push(new Array(b).fill(0));
    VW.push(Array.from({ length: b }, () => new Array(a).fill(0)));
    VB.push(new Array(b).fill(0));
  }
  const teacher = Array.from({ length: 3 }, () => Array.from({ length: 4 }, gauss));
  const X = Array.from({ length: N }, () => Array.from({ length: 4 }, () => rand() * 2 - 1));
  const Y = X.map((x) => {
    const scores = teacher.map((t) => t.reduce((acc, w, i) => acc + w * x[i], 0));
    return scores.indexOf(Math.max(...scores));
  });

  const forward = (x: number[]) => {
    const acts = [x];
    for (let l = 0; l < W.length; l++) {
      const z = W[l].map((row, j) => row.reduce((acc, w, i) => acc + w * acts[l][i], B[l][j]));
      if (l === W.length - 1) {
        const m = Math.max(...z), e = z.map((v) => Math.exp(v - m)), sum = e.reduce((p, c) => p + c, 0);
        acts.push(e.map((v) => v / sum));
      } else acts.push(z.map(Math.tanh));
    }
    return acts;
  };

  const run: Run = { W, B, X, Y, history: [], step: 0, forward, train: () => {} };

  const trainStep = () => {
    const gW = W.map((m) => m.map((r) => r.map(() => 0)));
    const gB = B.map((v) => v.map(() => 0));
    let loss = 0;
    for (let n = 0; n < N; n++) {
      const acts = forward(X[n]);
      const out = acts[acts.length - 1];
      loss -= Math.log(out[Y[n]] + 1e-12);
      let d = out.map((p, k) => p - (k === Y[n] ? 1 : 0)); // softmax + cross-entropy gradient
      for (let l = W.length - 1; l >= 0; l--) {
        for (let j = 0; j < d.length; j++) {
          gB[l][j] += d[j];
          for (let i = 0; i < acts[l].length; i++) gW[l][j][i] += d[j] * acts[l][i];
        }
        if (l > 0) {
          const next = d;
          d = acts[l].map((a, i) => (1 - a * a) * next.reduce((acc, dj, j) => acc + dj * W[l][j][i], 0));
        }
      }
    }
    for (let l = 0; l < W.length; l++)
      for (let j = 0; j < W[l].length; j++) {
        for (let i = 0; i < W[l][j].length; i++) {
          VW[l][j][i] = MOMENTUM * VW[l][j][i] - (LR * gW[l][j][i]) / N;
          W[l][j][i] += VW[l][j][i];
        }
        VB[l][j] = MOMENTUM * VB[l][j] - (LR * gB[l][j]) / N;
        B[l][j] += VB[l][j];
      }
    run.history.push(loss / N);
    run.step++;
  };

  run.train = (target) => {
    const end = Math.min(STEPS, target);
    while (run.step < end) trainStep();
  };
  return run;
}

export function trainAll(seed: number) {
  const run = createRun(seed);
  run.train(STEPS);
  return run;
}

export type Summary = { from: string; to: string; steps: number; correct: number; total: number; text: string };

/** The caption's numbers, all computed from the finished run; null until it has finished. */
export function summarize(run: Run): Summary | null {
  if (run.step < STEPS) return null;
  const from = run.history[0].toFixed(2);
  const to = run.history[run.history.length - 1].toFixed(3);
  let correct = 0;
  run.X.forEach((x, n) => {
    const out = run.forward(x).at(-1)!;
    if (out.indexOf(Math.max(...out)) === run.Y[n]) correct++;
  });
  const text = `Loss went from ${from} to ${to} in ${STEPS} steps, and it now labels ${correct} of ${N} samples correctly.`;
  return { from, to, steps: STEPS, correct, total: N, text };
}
