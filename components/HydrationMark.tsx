"use client";

import { useEffect } from "react";

/**
 * Marks <html data-hydrated> once React has hydrated the page. The buttons that only work with JavaScript (Copy email,
 * Retrain, Theme, QR code, Commands) stay hidden until then (globals.css), so a visitor without JavaScript never meets
 * a control that does nothing. They are hidden with visibility, which keeps their boxes: nothing moves when they appear.
 */
export default function HydrationMark() {
  useEffect(() => {
    document.documentElement.dataset.hydrated = "";
  }, []);
  return null;
}
