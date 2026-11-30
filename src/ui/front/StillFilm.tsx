import { PillLink } from "../kit/PillButton";
import { EggChip } from "./EggChip";

const SCENES = [
  { img: "/film/d/a060.webp", word: "Every evening", line: "At 9 pm, Rexion checks tomorrow’s weather for your town." },
  { img: "/film/d/b076.webp", word: "Too hot", line: "Tomorrow reaches 34 °C, the limit you set, so Rexion warns you tonight." },
  { img: "/film/d/b011.webp", word: "Ready", line: "You get three jobs, each with the time it must be done by." },
];

// Reduced-motion version: the hero and the three scenes as stills.
export function StillFilm() {
  return (
    <div className="still-film">
      <section className="still">
        <img src="/film/d/a001.webp" alt="" />
        <div className="still-copy">
          <h1 className="hero-title">Will tomorrow be too hot for your birds?</h1>
          <p>Free. No account, no wallet.</p>
          <PillLink href="/setup" mark={<EggChip />}>Set up your house</PillLink>
        </div>
      </section>
      {SCENES.map((s) => (
        <section className="still" key={s.word}>
          <img src={s.img} alt="" />
          <div className="still-copy"><h2 className="scene-word">{s.word}</h2><p className="scene-line">{s.line}</p></div>
        </section>
      ))}
      <section className="light light-still" aria-label="What Rexion does">
        <div className="light-body">
          <p className="light-text">Rexion checks the weather for your poultry house every evening, and tells you what to do before a hot day.</p>
          <div className="light-cta"><PillLink href="/setup" mark={<EggChip />}>Set up your house</PillLink></div>
        </div>
      </section>
    </div>
  );
}
