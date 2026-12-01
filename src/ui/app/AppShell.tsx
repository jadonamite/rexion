import type { ReactNode } from "react";
import { AppHeader } from "./AppHeader";
import { AppFooter } from "./AppFooter";
import "../kit/pill-button.css";
import "../kit/select-menu.css";
import "../kit/time-wheel.css";
import "./app.css";

// One centred card with the logo, a small egg, then the content, and the logo strip under it.
export function AppCard({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="ap-panel">
        <AppHeader />
        <main className="ap-main">
          <img className="ap-egg-top" src="/egg-whole.webp" alt="" width={61} height={80} aria-hidden="true" />
          {children}
        </main>
      </div>
      <AppFooter />
    </>
  );
}

// Product pages that are a single card: setup and the job card.
export function AppShell({ children }: { children: ReactNode }) {
  return <div className="ap"><AppCard>{children}</AppCard></div>;
}

// The house pages: the content picks its own layout (a card for the PIN, the full home once open).
export function AppFrame({ children }: { children: ReactNode }) {
  return <div className="ap ap-frame">{children}</div>;
}
