"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { TOOLS_EVENT, type ToolAction } from "@/components/CommandPalette";
import { getTheme, nextTheme, serverTheme, setPref, subscribe } from "@/lib/prefs";
import { SITE_URL, profile } from "@/lib/profile";

/**
 * The footer's quiet tools, and the feedback every tool shares:
 * - Theme: one button that steps System, Light, Dark; its label is the current mode ("Theme: system").
 * - QR code: a native modal <dialog> (focus containment, Escape, focus returns to the opener).
 * - The copy-email toast, a live region that always exists, so its message is announced. Copy email itself sits by
 *   the actions (components/CopyEmail.tsx) and the command menu runs it too, both through a `tools:run` event.
 */
export default function FooterTools() {
  const [toast, setToast] = useState<{ text: string; kind: "ok" | "error" } | null>(null);
  const theme = useSyncExternalStore(subscribe, getTheme, serverTheme);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const show = (text: string, kind: "ok" | "error") => {
    setToast({ text, kind });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), 4000);
  };

  const copyEmail = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(profile.email);
      show(`Copied ${profile.email}`, "ok");
    } catch {
      show(`Couldn't copy. The address is ${profile.email}`, "error");
    }
  }, []);

  useEffect(() => {
    const onRun = (e: Event) => {
      const action = (e as CustomEvent<ToolAction>).detail;
      if (action === "copy-email") void copyEmail();
      if (action === "qr") dialogRef.current?.showModal();
    };
    window.addEventListener(TOOLS_EVENT, onRun);
    return () => window.removeEventListener(TOOLS_EVENT, onRun);
  }, [copyEmail]);

  return (
    <>
      <button type="button" className="tool theme" onClick={() => setPref("theme", nextTheme(theme))}>
        Theme: {theme}
      </button>
      <button type="button" className="tool" onClick={() => dialogRef.current?.showModal()}>
        QR code
      </button>
      <p className="toast" role="status" data-kind={toast?.kind}>
        {toast?.text}
      </p>
      <dialog
        ref={dialogRef}
        className="qr-dialog"
        aria-labelledby="qr-title"
        // A click on the backdrop lands on the dialog element itself: close it.
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <h2 id="qr-title">Scan to open this page</h2>
        <div className="qr-frame">
          <Image src="/qr.svg" alt={`QR code for ${SITE_URL}`} width={220} height={220} unoptimized />
        </div>
        <p className="qr-url">{SITE_URL.replace("https://", "")}</p>
        <form method="dialog">
          <button type="submit" className="btn" autoFocus>
            Close
          </button>
        </form>
      </dialog>
    </>
  );
}
