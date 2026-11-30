"use client";
import { useEffect, useState } from "react";
import { PillButton } from "./kit/PillButton";
import "./kit/pill-button.css";
import "./consent.css";

const KEY = "rexion-consent";

export function ConsentBanner() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try { setOpen(localStorage.getItem(KEY) === null); } catch { setOpen(true); }
  }, []);
  const choose = (value: "essential" | "acknowledged") => {
    try { localStorage.setItem(KEY, value); } catch {}
    setOpen(false);
  };
  if (!open) return null;
  return (
    <section className="consent" aria-label="Cookies on Rexion">
      <p>
        Rexion sets no tracking or advertising cookies. This device stores one setting so the
        site remembers your answer here. <a href="/cookies">Cookie policy</a>
      </p>
      <div className="consent-actions">
        <PillButton chip={false} onClick={() => choose("acknowledged")}>Accept</PillButton>
        <button type="button" className="consent-link" onClick={() => choose("essential")}>Essential only</button>
      </div>
    </section>
  );
}
