// The proof sentence under the status line (app/page.tsx): real counts from the portfolio, linked to its sections.
// The numbers come from the portfolio's site.json "stats" (computed there by build.js from projects.json and the
// GitHub pull request data) and are copied into lib/stats.json by scripts/sync-portfolio.mjs, which validates them
// with parseStats below. No imports, so Node's type stripping runs this file in the sync script and its tests too.

/** The counts the portfolio publishes. lastPush is left behind: this page doesn't show it, and copying it would
 *  commit and redeploy this site after every push to any repo. */
export type Stats = {
  projects: number;
  /** Projects whose live demo answered the portfolio's daily check ("up"; "slow" and "down" are not counted). */
  demosUp: number;
  /** Merged pull requests to other people's github.com repos, and how many repos they went to. */
  mergedPrs: number;
  mergedRepos: number;
  /** Open pull requests: never shown as merged work. */
  openPrs: number;
  openRepos: number;
};

const KEYS = ["projects", "demosUp", "mergedPrs", "mergedRepos", "openPrs", "openRepos"] as const;

const PORTFOLIO = "https://portfolio.abhinesh.codes";
export const PROJECTS_HREF = `${PORTFOLIO}/#projects`;
export const OSS_HREF = `${PORTFOLIO}/#open-source`;

/** Returns the six counts, in a fixed order, or throws: each must be a non-negative safe integer, and the counts
 *  must agree with each other (a part is never more than its whole, and PRs and their repos are zero together). */
export function parseStats(value: unknown): Stats {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("stats is not an object");
  const raw = value as Record<string, unknown>;
  const out = {} as Stats;
  for (const key of KEYS) {
    const n = raw[key];
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) throw new Error(`stats.${key} is not a non-negative whole number`);
    out[key] = n;
  }
  if (out.demosUp > out.projects) throw new Error("stats.demosUp is more than stats.projects");
  for (const [prs, repos] of [["mergedPrs", "mergedRepos"], ["openPrs", "openRepos"]] as const) {
    if (out[repos] > out[prs] || (out[prs] > 0) !== (out[repos] > 0)) throw new Error(`stats.${repos} does not fit stats.${prs}`);
  }
  return out;
}

/** Whether the portfolio's open-source section has anything in it (it stays hidden otherwise), so the command menu
 *  only offers a jump there when it lands on something. Malformed stats: false. */
export function hasOpenSource(value: unknown): boolean {
  try {
    const s = parseStats(value);
    return s.mergedPrs + s.openPrs > 0;
  } catch {
    return false;
  }
}

export type ProofPart = { text: string; href: string };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The sentence's two linked clauses, each null when its count is zero; null for the whole line when both are, or
 *  when the stats are missing or malformed, so the page never shows a placeholder number. */
export function proofLine(value: unknown): { projects: ProofPart | null; merged: ProofPart | null } | null {
  let s: Stats;
  try {
    s = parseStats(value);
  } catch {
    return null;
  }
  const projects = s.projects
    ? { text: plural(s.projects, "project") + (s.demosUp ? `, ${s.demosUp} with ${s.demosUp === 1 ? "a live demo" : "live demos"}` : ""), href: PROJECTS_HREF }
    : null;
  const merged = s.mergedPrs ? { text: `${plural(s.mergedPrs, "pull request")} merged upstream`, href: OSS_HREF } : null;
  return projects || merged ? { projects, merged } : null;
}
