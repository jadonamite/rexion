import { markAt } from "../front/mark";

const MARK = markAt(4);

// The mark and name, top left of the content column.
export function AppHeader() {
  return (
    <header className="ap-bar">
      <a className="ap-brand" href="/" aria-label="Rexion home">
        <svg viewBox="0 0 1000 1000" aria-hidden="true">
          <defs>
            <mask id="app-ring" maskUnits="userSpaceOnUse" x="-1000" y="-1000" width="3000" height="3000">
              <rect x="-1000" y="-1000" width="3000" height="3000" fill="white" />
              <path d={MARK.ring} fill="black" />
            </mask>
          </defs>
          <path d={MARK.x} className="ap-x" mask="url(#app-ring)" />
          <path d={MARK.egg} className="ap-egg" />
        </svg>
        <span>Rexion</span>
      </a>
    </header>
  );
}
