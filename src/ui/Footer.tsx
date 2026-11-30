import { CookieIcon, ScrollIcon, ShieldCheckIcon } from "@phosphor-icons/react/dist/ssr";
import { PillLink } from "./kit/PillButton";
import { EggChip } from "./front/EggChip";
import { FitWord } from "./front/FitWord";
import "./kit/pill-button.css";
import "./footer.css";

const LINKS = [
  { href: "/terms", label: "Terms and conditions", Icon: ScrollIcon },
  { href: "/privacy", label: "Privacy policy", Icon: ShieldCheckIcon },
  { href: "/cookies", label: "Cookie policy", Icon: CookieIcon },
];

// The landing page closes on the full wordmark; other pages get the tagline row only.
export function Footer({ landing = false }: { landing?: boolean }) {
  return (
    <footer className="site-footer" data-landing={landing}>
      {landing && (
        <div className="footer-close">
          <p className="footer-question">Will tomorrow be too hot for your birds?</p>
          <PillLink href="/setup" mark={<EggChip />}>Set up your house</PillLink>
        </div>
      )}
      <div className="footer-row">
        <nav aria-label="Legal">
          {LINKS.map(({ href, label, Icon }) => (
            <a key={href} href={href} aria-label={label} title={label} className="footer-icon">
              <Icon weight="fill" size={20} aria-hidden="true" />
            </a>
          ))}
        </nav>
      </div>
      {landing && (
        <div className="footer-mark" aria-hidden="true">
          <FitWord className="footer-word" text="Rexion" gutter={0} phoneGutter={0} />
          <svg className="footer-egg" viewBox="0 0 100 126"><ellipse cx="50" cy="66" rx="44" ry="58" /></svg>
        </div>
      )}
      <p className="footer-legal">Rexion is made by Namite Studio.</p>
    </footer>
  );
}
