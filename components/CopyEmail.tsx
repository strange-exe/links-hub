"use client";

import { runTool } from "@/components/CommandPalette";

/** Copy email, beside View resume and Email. The copy and its message run in FooterTools (one toast for every tool). */
export default function CopyEmail() {
  return (
    <button type="button" className="tool" onClick={() => runTool("copy-email")}>
      Copy email
    </button>
  );
}
