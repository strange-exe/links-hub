// AG monogram: flat-topped A beside a geometric G, a plain stroke in the accent (--mark). Static since the Converged
// redesign (2026-12-03): the figure is the page's one moment, so the mark no longer loops.
export default function Monogram() {
  return (
    // viewBox cropped to the letters. One path per letter: the A's crossbar is a subpath.
    <svg className="mark" viewBox="8 18 104 66" role="img" aria-label="AG monogram">
      <path d="M14 78 L30 24 H38 L54 78 M21 60 H47" />
      <path d="M99.2 35.9 A25 25 0 1 0 105 52 H87" />
    </svg>
  );
}
