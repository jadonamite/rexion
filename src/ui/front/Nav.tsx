import { markAt } from "./mark";
import { EggChip } from "./EggChip";
import { HouseCta, OpenLink } from "./HouseCta";

const MARK = markAt(4);

// Top bar: the mark and name on the left, the setup button on the right. Tone follows the section beneath.
export function Nav() {
  return (
    <header className="site-nav" data-tone="light">
      <a className="nav-brand" href="/" aria-label="Rexion home">
        <svg viewBox="0 0 1000 1000" aria-hidden="true">
          <defs>
            <mask id="nav-ring" maskUnits="userSpaceOnUse" x="-1000" y="-1000" width="3000" height="3000">
              <rect x="-1000" y="-1000" width="3000" height="3000" fill="white" />
              <path d={MARK.ring} fill="black" />
            </mask>
          </defs>
          <path d={MARK.x} className="nav-x" mask="url(#nav-ring)" />
          <path d={MARK.egg} className="nav-egg" />
        </svg>
        <span>Rexion</span>
      </a>
      <span className="nav-end"><OpenLink label="My house" /><HouseCta /></span>
    </header>
  );
}
