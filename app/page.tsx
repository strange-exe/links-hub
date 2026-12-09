import { Fragment } from "react";
import CommandPalette from "@/components/CommandPalette";
import CopyEmail from "@/components/CopyEmail";
import Field from "@/components/Field";
import FooterTools from "@/components/FooterTools";
import Monogram from "@/components/Monogram";
import RoleCycle from "@/components/RoleCycle";
import { FIRST_SEED, summarize, trainAll } from "@/lib/converge";
import { featured, groups, listText, profile, replyTime, roles, skills } from "@/lib/profile";
import { hasOpenSource, proofLine } from "@/lib/proof";
import stats from "@/lib/stats.json";

// The figure's caption is real text in the static HTML: the page trains the first run here at build time, with the
// same code the browser runs (lib/converge.ts), so the numbers are computed, never typed.
const firstResult = summarize(trainAll(FIRST_SEED))?.text ?? "";

// The university's name is one name: no-break spaces keep it on one line. text-wrap: pretty (and plain wrapping at
// large text sizes) broke the role sentence as "at Graphic / Era, Dehradun." in every engine. Built from the code
// point, so the source holds no invisible character.
const NBSP = String.fromCodePoint(0xa0);
const roleLine = profile.role.replace(profile.university, profile.university.replaceAll(" ", NBSP));

// The proof sentence under the status line: the portfolio's own counts (lib/stats.json, copied and validated by
// scripts/sync-portfolio.mjs), worded and re-validated at build time, so it is plain HTML with no client script.
// Missing or malformed stats give no sentence at all, never a placeholder number.
const proof = proofLine(stats);
const proofParts = proof ? [proof.projects, proof.merged].filter((part) => part !== null) : [];

export default function Page() {
  const [first, ...rest] = profile.name.split(" ");
  return (
    <>
      <a className="skip" href="#links">
        Skip to links
      </a>

      <main className="page">
        <header className="identity">
          <Monogram />
          <h1 className="name">
            <span>{first}</span> <span>{rest.join(" ")}</span>
          </h1>
          <p className="role">
            {roleLine}, {profile.location.split(",")[0]}.
          </p>
          <RoleCycle roles={roles} />
          <p className="status">{profile.status}</p>
          {proofParts.length > 0 && (
            <p className="proof">
              {proofParts.map((part, i) => (
                <Fragment key={part.href}>
                  {i > 0 && " "}
                  <a href={part.href}>{part.text}</a>.
                </Fragment>
              ))}
            </p>
          )}
          <div className="ctas">
            <span className="pair">
              {/* Opens the in-site viewer (app/resume). A plain <a>, not next/link: the static export's nested RSC
                  prefetch file names 404 on plain hosts (__next.resume.__PAGE__.txt). */}
              <a className="btn primary" href="/resume/">
                View resume
              </a>
              <a className="btn" href={`mailto:${profile.email}`}>
                Email
              </a>
            </span>
            <CopyEmail />
          </div>
          {/* Under the actions, so it never moves them out of a phone's first viewport. Plain server HTML. */}
          <p className="reply">{replyTime}</p>
        </header>

        <Field initialResult={firstResult} />

        <div className="more">
          <nav id="links" aria-label="Profiles">
            {groups.map((group) => (
              <section className="group" key={group.title} aria-labelledby={`g-${group.title}`}>
                <h2 className="label" id={`g-${group.title}`}>
                  {group.title}
                </h2>
                <ul className="links">
                  {group.links.map((link) => (
                    <li key={link.key}>
                      <a className="link" href={link.href} rel="me">
                        <span className="lname">{link.label}</span>
                        <span className="handle">{link.handle}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </nav>

          <section className="feat" aria-labelledby="feat-h">
            <h2 className="label" id="feat-h">
              Featured project
            </h2>
            <h3>{featured.title}</h3>
            <p>{featured.summary}</p>
            {/* One item isn't a stack: the line shows only for two or more (the portfolio sync may send one). */}
            {featured.stack.length > 1 && <p className="feat-stack">Built with {listText(featured.stack)}</p>}
            <div className="feat-links">
              {featured.live && <a href={featured.live}>Live demo</a>}
              <a href={featured.source}>Source</a>
            </div>
          </section>
          <p className="skills">
            {first} works with {listText(skills)}.
          </p>
        </div>

        <footer className="foot">
          <p className="fine">
            © {new Date().getFullYear()} {profile.name}. More work at{" "}
            {/* <wbr>: at 200% text on a 320 px phone the host is wider than the column; it may break after the dot. */}
            <a href={profile.portfolio}>
              portfolio.<wbr />abhinesh.codes
            </a>
          </p>
          <FooterTools />
          <CommandPalette openSource={hasOpenSource(stats)} />
        </footer>
      </main>
    </>
  );
}
