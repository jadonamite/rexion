import { PillLink } from "../kit/PillButton";
import { EggChip } from "../front/EggChip";
import { markAt } from "../front/mark";
import "../kit/pill-button.css";
import "./lost.css";

const MARK = markAt(4);

// A page that does not exist: the cracked egg bops in the studio, one plain line, one way back.
export function Lost({ title, line }: { title: string; line: string }) {
  return (
    <main className="lost">
      <a className="lost-brand" href="/" aria-label="Rexion home">
        <svg viewBox="0 0 1000 1000" aria-hidden="true">
          <defs><mask id="lost-ring" maskUnits="userSpaceOnUse" x="-1000" y="-1000" width="3000" height="3000"><rect x="-1000" y="-1000" width="3000" height="3000" fill="white" /><path d={MARK.ring} fill="black" /></mask></defs>
          <path d={MARK.x} className="lost-x" mask="url(#lost-ring)" />
          <path d={MARK.egg} className="lost-egg-mark" />
        </svg>
        <span>Rexion</span>
      </a>
      <div className="lost-stage" aria-hidden="true">
        <p className="lost-code">404</p>
        <div className="lost-egg"><img src="/egg-cracked.webp" alt="" /></div>
        <div className="lost-shadow" />
      </div>
      <div className="lost-copy">
        <h1>{title}</h1>
        <p>{line}</p>
        <PillLink href="/" mark={<EggChip />}>Back to home</PillLink>
      </div>
    </main>
  );
}
