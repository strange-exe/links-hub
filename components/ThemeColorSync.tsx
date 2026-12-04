"use client";

import { useEffect } from "react";
import { getTheme, syncThemeColor } from "@/lib/prefs";

/**
 * Keeps the browser UI colour on a manual colour mode for the whole visit. A client-side navigation (for example
 * "Back to links" from the resume) makes Next render the viewport's theme-color metas again with their own media
 * queries, which undid the mode the pre-paint script and setPref had applied. The root layout stays mounted across
 * navigations, so one observer on <head> re-applies the mode whenever a theme-color meta is added or its media
 * changes. syncThemeColor writes only on a change, so its own writes don't loop.
 */
export default function ThemeColorSync() {
  useEffect(() => {
    const sync = () => syncThemeColor(getTheme());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ["media"] });
    return () => observer.disconnect();
  }, []);
  return null;
}
