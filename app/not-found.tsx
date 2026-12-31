import type { Metadata } from "next";
import Link from "next/link";
import { profile } from "@/lib/profile";

// The static export writes this as out/404.html, which Cloudflare serves with a 404 status for any unknown path
// (wrangler.jsonc, not_found_handling "404-page"). It renders inside app/layout.tsx, so it gets the site's fonts,
// tokens and the pre-paint theme script; without this file Next drew its own page in pure black and white and
// system-ui, ignoring a saved theme. Plain server HTML: the link home works without JavaScript.
export const metadata: Metadata = {
  title: `Page not found · ${profile.name}`,
};

export default function NotFound() {
  return (
    <main className="lost">
      <p className="label">404</p>
      <h1>Page not found</h1>
      <p className="lost-copy">Nothing lives at this address. The links, the resume and email are one step back.</p>
      {/* next/link without prefetch, like the resume viewer's Back to links: an <a href="/"> in the HTML, so it works
          without JavaScript too. */}
      <Link className="btn primary" href="/" prefetch={false}>
        Back to links
      </Link>
    </main>
  );
}
