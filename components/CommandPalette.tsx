"use client";

import { MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { getMotion, getReduce, serverReduce, setPref, subscribeReduce } from "@/lib/prefs";
import { SITE_URL, featured, groups, profile } from "@/lib/profile";
import { OSS_HREF } from "@/lib/proof";

/** Asks FooterTools to run one of its actions, so their feedback (toast, dialog) lives in one place. */
export const TOOLS_EVENT = "tools:run";
export type ToolAction = "copy-email" | "qr";

// Listbox groups, in display order. The flat option index (cmd-0, cmd-1...) follows this order, so the arrow keys,
// Home and End move straight across group boundaries.
const GROUPS = ["Open", "Profiles", "Actions", "Display"] as const;
type Group = (typeof GROUPS)[number];
type Command = { id: string; group: Group; label: string; detail: string } & ({ href: string } | { run: () => void });

export const runTool = (action: ToolAction) => window.dispatchEvent(new CustomEvent<ToolAction>(TOOLS_EVENT, { detail: action }));
const host = (url: string) => new URL(url).host;

// The detail column always names what a command opens or changes: a page, site or repo, a handle, the address an
// action uses, or the setting it flips.
const COMMANDS: Command[] = [
  { id: "resume", group: "Open", label: "Open resume", detail: "/resume", href: "/resume/" },
  ...(featured.live
    ? [{ id: "demo", group: "Open" as const, label: `${featured.title}: live demo`, detail: host(featured.live), href: featured.live }]
    : []),
  { id: "source", group: "Open", label: `${featured.title}: source`, detail: new URL(featured.source).pathname.slice(1), href: featured.source },
  // The portfolio's open-source section (lib/proof.ts; offered only when it has PRs, see openSource below)
  { id: "oss", group: "Open", label: "Open source work", detail: OSS_HREF.replace(/^https:\/\//, ""), href: OSS_HREF },
  ...groups.flatMap((g) =>
    g.links.map((l) => ({ id: l.key, group: "Profiles" as const, label: l.label, detail: l.handle, href: l.href })),
  ),
  { id: "email", group: "Actions", label: "Email Abhinesh", detail: profile.email, href: `mailto:${profile.email}` },
  { id: "copy", group: "Actions", label: "Copy email address", detail: profile.email, run: () => runTool("copy-email") },
  { id: "qr", group: "Actions", label: "Show QR code", detail: host(SITE_URL), run: () => runTool("qr") },
  { id: "light", group: "Display", label: "Theme: light", detail: "colour mode", run: () => setPref("theme", "light") },
  { id: "dark", group: "Display", label: "Theme: dark", detail: "colour mode", run: () => setPref("theme", "dark") },
  { id: "system", group: "Display", label: "Theme: system", detail: "colour mode", run: () => setPref("theme", "system") },
  {
    id: "motion",
    group: "Display",
    label: "Pause or resume the roles",
    detail: "rotating line",
    run: () => setPref("motion", getMotion() === "paused" ? "on" : "paused"),
  },
];

// The shortcut keycap follows the platform: Command on Apple devices, Ctrl elsewhere. Read after hydration
// (useSyncExternalStore renders the server value first), so the static HTML never mismatches.
type Keys = "mac" | "ctrl";
const noSubscribe = () => () => {};
const clientKeys = (): Keys => {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac|iphone|ipad|ipod/i.test(nav.userAgentData?.platform || nav.platform || "") ? "mac" : "ctrl";
};
const serverKeys = (): Keys => "ctrl";
const KEYCAP: Record<Keys, string> = { mac: `${String.fromCodePoint(0x2318)} K`, ctrl: "Ctrl K" };

/**
 * The footer's Commands button and the command menu it opens (also Ctrl/Cmd+K from anywhere).
 * - Menu: a native <dialog> (modal focus containment, Escape, focus returns to the opener) holding a WAI-ARIA APG
 *   combobox (the input) that owns a grouped listbox through aria-activedescendant. Up/Down/Home/End move, Enter runs.
 *   Groups follow the APG grouped listbox: role="group" labelled by a presentational heading.
 * - It opens on the first command (Open resume), so Enter does the page's main job.
 * - Only Ctrl/Cmd+K is a global shortcut: single-letter shortcuts would fail WCAG 2.1.4 (no way to turn them off).
 */
export default function CommandPalette({ openSource = true }: { openSource?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const keys = useSyncExternalStore(noSubscribe, clientKeys, serverKeys);
  // Reduced motion: the roles never move and their Pause is hidden, so the menu doesn't offer it either.
  const reduce = useSyncExternalStore(subscribeReduce, getReduce, serverReduce);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    // The page passes openSource: no PRs means the portfolio hides that section, so there is nothing to jump to.
    const all = COMMANDS.filter((c) => !(reduce && c.id === "motion") && (openSource || c.id !== "oss"));
    return q ? all.filter((c) => `${c.label} ${c.detail}`.toLowerCase().includes(q)) : all;
  }, [query, reduce, openSource]);
  const current = Math.min(active, shown.length - 1);
  const sections = useMemo(
    () =>
      GROUPS.map((name) => ({ name, items: shown.map((c, i) => ({ c, i })).filter(({ c }) => c.group === name) })).filter(
        (s) => s.items.length,
      ),
    [shown],
  );

  const open = useCallback(() => {
    setQuery("");
    setActive(0);
    dialog.current?.showModal();
    // A list scrolled down last time opens at the top again.
    const list = document.getElementById("cmd-list");
    if (list) list.scrollTop = 0;
    input.current?.focus();
  }, []);
  const run = (c: Command) => {
    dialog.current?.close();
    if ("run" in c) c.run();
    else window.location.href = c.href;
  };

  // Ctrl/Cmd+K toggles the menu from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (dialog.current?.open) dialog.current.close();
        else open();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // Keep the active option in view while arrowing through a long list.
  useEffect(() => {
    document.getElementById(`cmd-${current}`)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const n = shown.length;
    if (!n) return;
    const move: Record<string, number> = { ArrowDown: (current + 1) % n, ArrowUp: (current - 1 + n) % n, Home: 0, End: n - 1 };
    if (e.key in move) {
      e.preventDefault();
      setActive(move[e.key]);
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(shown[current]);
    }
  };

  return (
    <>
      <button
        type="button"
        className="tool cmd"
        onClick={open}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        data-keys={keys}
      >
        Commands
        <kbd aria-hidden="true">{KEYCAP[keys]}</kbd>
      </button>

      <dialog
        ref={dialog}
        className="palette"
        aria-label="Command menu"
        // A click on the backdrop lands on the dialog element itself: close it.
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="palette-in">
          <MagnifyingGlassIcon size={18} weight="regular" aria-hidden="true" />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmd-list"
            aria-autocomplete="list"
            aria-activedescendant={shown.length ? `cmd-${current}` : undefined}
            aria-label="Search commands"
            // Short enough to show whole beside the touch Close button at 320 px.
            placeholder="Search commands"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onInputKey}
          />
          {/* Fine pointers get the Esc keycap; touch screens have no Escape key, so they get a real button. */}
          <kbd aria-hidden="true">Esc</kbd>
          <button type="button" className="palette-close" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </div>
        <div id="cmd-list" role="listbox" aria-label="Commands">
          {sections.length ? (
            sections.map(({ name, items }) => (
              <ul key={name} role="group" aria-labelledby={`cmd-g-${name}`}>
                <li role="presentation" id={`cmd-g-${name}`} className="palette-group">
                  {name}
                </li>
                {items.map(({ c, i }) => (
                  <li
                    key={c.id}
                    id={`cmd-${i}`}
                    role="option"
                    aria-selected={i === current}
                    onMouseMove={() => i !== current && setActive(i)}
                    onClick={() => run(c)}
                  >
                    <span>{c.label}</span>
                    <span className="detail">{c.detail}</span>
                  </li>
                ))}
              </ul>
            ))
          ) : (
            <div className="empty" role="option" aria-selected="false" aria-disabled="true">
              No match. Try resume, email or GitHub.
            </div>
          )}
        </div>
        <p className="palette-hint" aria-hidden="true">
          <span>Up/Down to move</span>
          <span>Enter to open</span>
        </p>
      </dialog>
    </>
  );
}
