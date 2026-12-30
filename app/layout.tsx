import type { Metadata, Viewport } from "next";
import { Geist, JetBrains_Mono } from "next/font/google";
import HydrationMark from "@/components/HydrationMark";
import ThemeColorSync from "@/components/ThemeColorSync";
import { THEME_COLORS, THEME_MEDIA } from "@/lib/prefs";
import { SITE_URL, groups, profile } from "@/lib/profile";
import "./globals.css";

// Display/body: Geist. Labels: JetBrains Mono, the same mono the portfolio uses.
// Calling the loaders self-hosts and preloads the fonts and emits their @font-face rules. globals.css names the
// families directly ("Geist", "JetBrains Mono") with its own fallbacks: next/font's automatic fallback is Arial for
// both, sized by average letter width, which left the mono labels up to 23% wider than JetBrains Mono (Copy email
// wrapped to its own line on phones until the web font arrived), and its class variables list that fallback second.
// (adjustFontFallback: false did not stop Turbopack 16.4.6 emitting it, checked in the build output.) The loaders
// must be assigned to a module-level const, and the variables stay on <html> for anything that wants the plain stack.
// display "optional": the preloaded web fonts are used only if they are ready within the browser's short block
// period; otherwise this visit keeps the metric-matched fallback and the next one (cached) gets the web font. With
// "swap", a late font re-wrapped lines the fallback can't match exactly: Arial and its Linux twin Liberation Sans
// (macOS, Linux) put "Building AI tools and intelligent systems." on one line where Geist takes two at 1024 px, and
// no size-adjust fixes every width (102.8% fixed 1024 and broke 390 px without JS; first CI run on Linux, 2026-12-05).
const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "optional" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "optional" });

const description = `${profile.role}. ${profile.tagline} ${profile.status}.`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: `${profile.name} · Links`,
  description,
  alternates: { canonical: "/" },
  openGraph: {
    type: "profile",
    url: "/",
    siteName: `${profile.name} · Links`,
    title: `${profile.name} · Links`,
    description,
  },
  twitter: { card: "summary_large_image", title: `${profile.name} · Links`, description },
};

export const viewport: Viewport = {
  themeColor: [
    { media: THEME_MEDIA.dark, color: THEME_COLORS.dark },
    { media: THEME_MEDIA.light, color: THEME_COLORS.light },
  ],
};

// Runs before first paint so a saved colour mode or paused roles never flash the wrong state, and the browser UI
// colour (theme-color, emitted above this script in <head>) follows a saved mode by switching each meta's media,
// never its content (see syncThemeColor). Constant string with no user data; keys and values match lib/prefs.ts
// (setPref / syncThemeColor). scripts/gen-headers.mjs hashes it into the CSP.
const prefsScript = `try{var d=document.documentElement,t=localStorage.getItem("theme");if(t==="light"||t==="dark"){d.dataset.theme=t;document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.media=(m.content==="${THEME_COLORS.dark}")===(t==="dark")?"all":"not all"})}if(localStorage.getItem("motion")==="paused")d.dataset.motion="paused"}catch(e){}`;

// Starts loading globals.css's metric-matched fallback faces ("Geist Fallback Segoe", "JetBrains Mono Fallback
// Consolas", ...: local() fonts, no download) before first paint. Firefox only loads a fallback @font-face once the
// web font before it has failed or arrived, so while the web fonts were on their way it drew the page in the plain
// system fonts, which wrap differently (Copy email took its own line at 360 px; the swap moved the page 21-53 px).
// Chromium and WebKit already use them; loading them early is harmless there. This inline script comes after the
// stylesheet in <head>, so the browser runs it once the stylesheet (and its @font-face rules) has loaded. next/font's
// own "Geist Fallback" (nothing after the word) is not matched. Constant string, hashed into the CSP like the one above.
// Without JavaScript, globals.css's body::before/::after runs ask for the same faces, but only from the first layout,
// so Firefox applies them just after its first paint. Both stay: with the CSS runs alone, Firefox drew its first frames
// in system fonts and the caption gained a line at 320 px (e2e "web fonts late", 2026-12-04).
const fallbackFontsScript = `try{document.fonts.forEach(function(f){if(/ Fallback ./.test(f.family))f.load().catch(function(){})})}catch(e){}`;

// Person schema so search engines can link these profiles together.
const personLd = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: profile.name,
  url: SITE_URL,
  email: `mailto:${profile.email}`,
  jobTitle: "Student, B.Tech CSE (AI & ML)",
  affiliation: { "@type": "CollegeOrUniversity", name: profile.university },
  address: { "@type": "PostalAddress", addressLocality: "Dehradun", addressCountry: "IN" },
  sameAs: groups.flatMap((g) => g.links.map((l) => l.href)),
};

// Characters that must not appear raw inside an inline <script>: <, >, & and the two JS line separators.
const UNSAFE_IN_SCRIPT = new Set([0x3c, 0x3e, 0x26, 0x2028, 0x2029]);

/** JSON safe to embed in a <script> tag: unsafe characters become \uXXXX escapes, which JSON parsers read back. */
function safeJson(value: unknown) {
  let out = "";
  for (const ch of JSON.stringify(value)) {
    const code = ch.charCodeAt(0);
    out += UNSAFE_IN_SCRIPT.has(code) ? "\\u" + code.toString(16).padStart(4, "0") : ch;
  }
  return out;
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The prefs script may set data-theme / data-motion before React hydrates.
    <html lang="en" className={`${geist.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: prefsScript }} />
        <script dangerouslySetInnerHTML={{ __html: fallbackFontsScript }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJson(personLd) }} />
        {/* Animated tab icon (the monogram's 7 s draw loop); a same-origin file, so script-src 'self' covers it.
            Source: public/tab-icon.js, identical on the portfolio; scripts/tab-icon.test.mjs checks its timing. The
            production build loads a minified, content-hashed copy instead (scripts/build-tab-icon.mjs, next.config.ts). */}
        <script src={process.env.TAB_ICON_SRC ?? "/tab-icon.js"} defer />
      </head>
      <body>
        <ThemeColorSync />
        <HydrationMark />
        {children}
      </body>
    </html>
  );
}
