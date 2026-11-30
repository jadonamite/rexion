import type { ReactNode } from "react";
import { AppHeader } from "./AppHeader";
import { AppFooter } from "./AppFooter";
import "../kit/pill-button.css";
import "../kit/select-menu.css";
import "../kit/time-wheel.css";
import "./app.css";

// Product pages: a card with the content on the left and one film still beside it, then the logo strip.
export function AppShell({ art, artPosition = "50% 60%", children }: { art: string; artPosition?: string; children: ReactNode }) {
  return (
    <div className="ap">
      <div className="ap-panel">
        <div className="ap-side">
          <AppHeader />
          <main className="ap-main">{children}</main>
        </div>
        <figure className="ap-art" aria-hidden="true"><img src={art} alt="" style={{ objectPosition: artPosition }} /></figure>
      </div>
      <AppFooter />
    </div>
  );
}
