import { markAt } from "../front/mark";

const MARK = markAt(4);

// The footer strip: the mark alone.
export function AppFooter() {
  return (
    <footer className="ap-footer">
      <a href="/" aria-label="Rexion home">
        <svg viewBox="0 0 1000 1000" aria-hidden="true">
          <defs>
            <mask id="foot-ring" maskUnits="userSpaceOnUse" x="-1000" y="-1000" width="3000" height="3000">
              <rect x="-1000" y="-1000" width="3000" height="3000" fill="white" />
              <path d={MARK.ring} fill="black" />
            </mask>
          </defs>
          <path d={MARK.x} className="ap-x" mask="url(#foot-ring)" />
          <path d={MARK.egg} className="ap-egg" />
        </svg>
      </a>
    </footer>
  );
}
