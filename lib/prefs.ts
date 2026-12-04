// Visitor preferences live as data attributes on <html> (set before paint by the script in layout.tsx)
// and in localStorage. Components read them with useSyncExternalStore, so the DOM is the single source of truth.
// "motion" is the rotating roles' Pause control (components/RoleCycle.tsx) and pauses only that line. The key predates
// the Converged redesign, when it paused every loop; today the roles are the only loop. Figure 1 (Field.tsx) is not
// one: it trains once for about 4 s and stops, so it runs whatever this pref says. Any saved value other than
// "paused" is ignored by the pre-paint script and read as "on" here, so old or hand-edited storage can't break the page.

export type Theme = "system" | "light" | "dark";
export type Motion = "on" | "paused";

const DEFAULTS = { theme: "system", motion: "on" } as const;
type Key = keyof typeof DEFAULTS;

export function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-motion"] });
  return () => observer.disconnect();
}

export const getTheme = (): Theme => {
  const t = document.documentElement.dataset.theme;
  return t === "light" || t === "dark" ? t : "system";
};
export const getMotion = (): Motion => (document.documentElement.dataset.motion === "paused" ? "paused" : "on");
export const serverTheme = (): Theme => "system";
export const serverMotion = (): Motion => "on";

/** prefers-reduced-motion as a useSyncExternalStore source (RoleCycle, CommandPalette); false on the server. */
const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";
export const subscribeReduce = (onChange: () => void) => {
  const mq = matchMedia(REDUCE_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};
export const getReduce = () => matchMedia(REDUCE_QUERY).matches;
export const serverReduce = () => false;

/** Browser UI colour per scheme (<meta name="theme-color">, set in layout.tsx); the same as --bg in globals.css. */
export const THEME_COLORS = { light: "#fcfcfd", dark: "#0c0d0f" } as const;

/** The order the footer's Theme button steps through. */
export const THEME_ORDER: Theme[] = ["system", "light", "dark"];
export const nextTheme = (t: Theme): Theme => THEME_ORDER[(THEME_ORDER.indexOf(t) + 1) % THEME_ORDER.length];

/** Each theme-color meta's own media query (the System behaviour). */
export const THEME_MEDIA = { light: "(prefers-color-scheme: light)", dark: "(prefers-color-scheme: dark)" } as const;

/**
 * Makes the browser UI colour follow a manual mode: the meta whose colour matches the mode gets media "all", the
 * other "not all"; System restores both media queries. Only `media` changes, never `content`: React hydrates
 * <meta> by its content (react-dom matches hoistables on content/name/property), so a changed content made it
 * insert a duplicate meta. The pre-paint script in layout.tsx does the same for a saved mode.
 * Spec: https://html.spec.whatwg.org/multipage/semantics.html#meta-theme-color (the first meta whose media
 * matches wins).
 */
export function syncThemeColor(theme: Theme) {
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const own = meta.content === THEME_COLORS.dark ? "dark" : "light";
    const media = theme === "system" ? THEME_MEDIA[own] : own === theme ? "all" : "not all";
    // Write only on a change: ThemeColorSync observes `media`, and an equal write still queues a mutation record.
    if (meta.media !== media) meta.media = media;
  }
}

export function setPref(key: Key, value: string) {
  const root = document.documentElement;
  const isDefault = value === DEFAULTS[key];
  if (isDefault) delete root.dataset[key];
  else root.dataset[key] = value;
  if (key === "theme") syncThemeColor(value as Theme);
  try {
    if (isDefault) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage can be blocked (private mode): the choice still applies for this visit.
  }
}
