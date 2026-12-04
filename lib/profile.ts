// Single source of truth for the page content. Edit this file to change links.
import featuredJson from "./featured.json";

export type IconName = "github" | "linkedin" | "globe" | "instagram" | "discord" | "code";

export type LinkItem = {
  key: string;
  label: string;
  handle: string;
  href: string;
  icon: IconName;
};

export type LinkGroup = { title: string; links: LinkItem[] };

export const SITE_URL = "https://links.abhinesh.codes";

const UNIVERSITY = "Graphic Era";

export const profile = {
  name: "Abhinesh Gangwar",
  role: `B.Tech CSE (AI & ML) at ${UNIVERSITY}`,
  /** One name: the page keeps it on one line (app/page.tsx), and the Person schema names it (app/layout.tsx). */
  university: UNIVERSITY,
  location: "Dehradun, India",
  status: "Open to SWE or ML internships",
  tagline: "Building AI tools and intelligent systems.",
  email: "work.abhinesh@gmail.com",
  resume: "https://abhinesh.codes/resume.pdf",
  portfolio: "https://abhinesh.codes",
};

/** The rotating second line under the role (components/RoleCycle.tsx). The owner's own phrases, copied from the
 *  hero of abhinesh.codes (index.html, #typewriter data-roles); the first is the tagline. */
export const roles = [
  profile.tagline,
  "Orchestrating data workflows and APIs.",
  "Deploying full-stack applications.",
  "Exploring applied Machine Learning.",
];

/** The skills sentence under the featured project, written mid-sentence (lower case unless a name). Every item comes
 *  from abhinesh.codes (About: focus and primary stack; Revlens AI's stack), so it never claims a skill the
 *  portfolio doesn't. It doesn't follow the featured project, which can change without this file. */
export const skills = [
  "Python",
  "JavaScript",
  "Node.js",
  "FastAPI",
  "PostgreSQL",
  "applied NLP",
  "API backends",
  "full-stack web apps",
];

/** "a, b and c" (no serial comma, as in the rest of the copy). */
export const listText = (items: string[]) =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/** The portfolio's first pinned project, copied from abhinesh.codes/projects.json by scripts/sync-portfolio.mjs
 *  (run on a schedule by .github/workflows/sync-portfolio.yml). Pick it at abhinesh.codes/pick/, not here. */
export const featured: Featured = featuredJson;

export type Featured = {
  title: string;
  summary: string;
  stack: string[];
  live: string | null; // projects without a demo have no live link
  source: string;
};

export const groups: LinkGroup[] = [
  {
    title: "Work",
    links: [
      { key: "gh", label: "GitHub", handle: "strange-exe", href: "https://github.com/strange-exe", icon: "github" },
      { key: "in", label: "LinkedIn", handle: "abhinesh-exe", href: "https://www.linkedin.com/in/abhinesh-exe", icon: "linkedin" },
      { key: "pf", label: "Portfolio", handle: "abhinesh.codes", href: "https://abhinesh.codes", icon: "globe" },
    ],
  },
  {
    title: "Elsewhere",
    links: [
      { key: "ig", label: "Instagram", handle: "_abhinesh.exe", href: "https://www.instagram.com/_abhinesh.exe/", icon: "instagram" },
      { key: "dc", label: "Discord", handle: "strange.io", href: "https://discord.com/users/1023977968562876536/", icon: "discord" },
      // URL as linked from the resume PDF. Phosphor has no LeetCode mark, so it uses the code-brackets icon.
      { key: "lc", label: "LeetCode", handle: "Abhinesh-exe", href: "https://leetcode.com/u/Abhinesh-exe/", icon: "code" },
    ],
  },
];
