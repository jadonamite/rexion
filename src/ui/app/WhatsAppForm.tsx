"use client";
import { useEffect, useState } from "react";
import { WhatsappLogoIcon } from "@phosphor-icons/react/dist/ssr";
import { PillButton } from "../kit/PillButton";
import { CONSENT_TEXT } from "../../core/whatsappConsent";

type State = "checking" | "hidden" | "off" | "open" | "busy" | "on";
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } } };

// "Get the card on WhatsApp": a number and an explicit tick before anything is sent.
export function WhatsAppForm({ path, auth, storeKey }: { path: string; auth?: string; storeKey: string }) {
  const [state, setState] = useState<State>("checking");
  const [phone, setPhone] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const headers = { "content-type": "application/json", ...(auth ? { authorization: `Bearer ${auth}` } : {}) };

  useEffect(() => {
    (async () => {
      try { if (!(await fetch("/api/whatsapp/status")).ok) { setState("hidden"); return; } } catch { setState("hidden"); return; }
      const mine = store.get(storeKey);
      setSaved(mine); setState(mine ? "on" : "off");
    })();
  }, [storeKey]);

  async function turnOn(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setState("busy");
    try {
      const res = await fetch(path, { method: "POST", headers, body: JSON.stringify({ phone, consent: agreed }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(typeof data.error === "string" ? data.error : "That did not work. Try again."); setState("open"); return; }
      store.set(storeKey, phone); setSaved(phone); setPhone(""); setAgreed(false); setState("on");
    } catch { setError("That did not work. Check your connection and try again."); setState("open"); }
  }
  async function turnOff() {
    if (!saved) return;
    setError(null); setState("busy");
    try {
      const res = await fetch(path, { method: "DELETE", headers, body: JSON.stringify({ phone: saved }) });
      if (!res.ok) throw new Error();
      store.set(storeKey, null); setSaved(null); setState("off");
    } catch { setError("That did not work. Try again."); setState("on"); }
  }

  if (state === "checking" || state === "hidden") return null;
  if (state === "off") return (
    <div className="nb">
      <button type="button" className="nb-btn" onClick={() => setState("open")}>
        <span className="nb-icon" aria-hidden="true"><WhatsappLogoIcon weight="fill" size={18} /></span>
        <span className="nb-t">Get the evening card on WhatsApp</span>
      </button>
    </div>
  );
  if (state === "on") return (
    <div className="nb">
      <button type="button" className="nb-btn is-on" aria-pressed="true" onClick={turnOff}>
        <span className="nb-icon" aria-hidden="true"><WhatsappLogoIcon weight="fill" size={18} /></span>
        <span className="nb-t">WhatsApp messages go to {saved}</span>
        <span className="nb-stop">Stop</span>
      </button>
      {error && <p className="ap-error" role="alert">{error}</p>}
    </div>
  );
  return (
    <form className="nb wa-form" onSubmit={turnOn}>
      <label className="ap-label" htmlFor="wa-phone">Your WhatsApp number</label>
      <input id="wa-phone" className="ap-input" type="tel" inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" value={phone} onChange={(e) => setPhone(e.target.value.slice(0, 20))} />
      <label className="ap-check wa-consent">
        <input className="ap-box" type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>{CONSENT_TEXT}</span>
      </label>
      {error && <p className="ap-error" role="alert">{error}</p>}
      <PillButton type="submit" className="ap-wide" chip={false} disabled={!agreed || phone.trim().length < 10 || state === "busy"}>Turn on WhatsApp</PillButton>
    </form>
  );
}
