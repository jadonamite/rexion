"use client";
import { useEffect, useState } from "react";
import { WhatsappLogoIcon } from "@phosphor-icons/react/dist/ssr";
import { PillButton, PillLink } from "../kit/PillButton";
import { CONSENT_TEXT } from "../../core/whatsappConsent";

type State = "checking" | "hidden" | "off" | "open" | "busy" | "pending" | "on" | "stopped";
type Saved = { phone: string; link?: string; until?: number };
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } } };
const readSaved = (k: string): Saved | null => { try { const v = JSON.parse(store.get(k) ?? "null"); return v && typeof v.phone === "string" ? v : null; } catch { return null; } };

// "Get the evening card on WhatsApp": a number, an explicit tick, then a message sent from that phone to prove it is theirs.
export function WhatsAppForm({ path, auth, storeKey }: { path: string; auth?: string; storeKey: string }) {
  const [state, setState] = useState<State>("checking");
  const [phone, setPhone] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [error, setError] = useState<string | null>(null);
  const headers = { "content-type": "application/json", ...(auth ? { authorization: `Bearer ${auth}` } : {}) };

  async function check(s: Saved): Promise<"none" | "pending" | "confirmed" | "stopped" | null> {
    try {
      const res = await fetch(`${path}?phone=${encodeURIComponent(s.phone)}`, { headers });
      return res.ok ? (await res.json()).state : null;
    } catch { return null; }
  }
  function apply(s: Saved, server: "none" | "pending" | "confirmed" | "stopped" | null) {
    if (server === "confirmed") { setState("on"); return; }
    if (server === "stopped") { setState("stopped"); return; }
    if (server === "pending" && s.link && s.until && s.until > Date.now()) { setState("pending"); return; }
    store.set(storeKey, null); setSaved(null); setState("off");
  }

  useEffect(() => {
    (async () => {
      try { if (!(await fetch("/api/whatsapp/status")).ok) { setState("hidden"); return; } } catch { setState("hidden"); return; }
      const mine = readSaved(storeKey);
      if (!mine) { setState("off"); return; }
      setSaved(mine); apply(mine, await check(mine));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeKey]);

  // While waiting for the confirmation message, look every few seconds.
  useEffect(() => {
    if (state !== "pending" || !saved) return;
    const t = setInterval(async () => { const r = await check(saved); if (r !== "pending") apply(saved, r); }, 4000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, saved]);

  async function signUp(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setState("busy");
    try {
      const res = await fetch(path, { method: "POST", headers, body: JSON.stringify({ phone, consent: agreed }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(typeof data.error === "string" ? data.error : "That did not work. Try again."); setState("open"); return; }
      const s: Saved = data.state === "pending" ? { phone, link: data.link, until: Date.parse(data.expiresAt) } : { phone };
      store.set(storeKey, JSON.stringify(s)); setSaved(s); setPhone(""); setAgreed(false);
      setState(data.state === "pending" ? "pending" : "on");
    } catch { setError("That did not work. Check your connection and try again."); setState("open"); }
  }
  async function stop() {
    if (!saved) return;
    setError(null); setState("busy");
    try {
      const res = await fetch(path, { method: "DELETE", headers, body: JSON.stringify({ phone: saved.phone }) });
      if (!res.ok) throw new Error();
      store.set(storeKey, null); setSaved(null); setState("off");
    } catch { setError("That did not work. Try again."); setState(saved.link ? "pending" : "on"); }
  }

  if (state === "checking" || state === "hidden") return null;
  if (state === "off" || state === "stopped") return (
    <div className="nb">
      <button type="button" className="nb-btn" onClick={() => { setSaved(null); store.set(storeKey, null); setState("open"); }}>
        <span className="nb-icon" aria-hidden="true"><WhatsappLogoIcon weight="fill" size={18} /></span>
        <span className="nb-t">{state === "stopped" ? "WhatsApp messages stopped. Turn them on again" : "Get the evening card on WhatsApp"}</span>
      </button>
    </div>
  );
  if (state === "pending" && saved) return (
    <div className="nb wa-form">
      <p className="ap-hint">One more step. Send the message from {saved.phone} to confirm the number is yours. It is ready written; just press send in WhatsApp. It works for 15 minutes.</p>
      <PillLink href={saved.link} target="_blank" rel="noopener noreferrer" className="ap-wide" chip={false}>Confirm on WhatsApp</PillLink>
      <button type="button" className="nb-btn" onClick={stop}><span className="nb-t">Cancel</span></button>
      {error && <p className="ap-error" role="alert">{error}</p>}
    </div>
  );
  if (state === "on" && saved) return (
    <div className="nb">
      <button type="button" className="nb-btn is-on" aria-pressed="true" onClick={stop}>
        <span className="nb-icon" aria-hidden="true"><WhatsappLogoIcon weight="fill" size={18} /></span>
        <span className="nb-t">WhatsApp messages go to {saved.phone}</span>
        <span className="nb-stop">Stop</span>
      </button>
      {error && <p className="ap-error" role="alert">{error}</p>}
    </div>
  );
  return (
    <form className="nb wa-form" onSubmit={signUp}>
      <label className="ap-label" htmlFor="wa-phone">Your WhatsApp number</label>
      <input id="wa-phone" className="ap-input" type="tel" inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" value={phone} onChange={(e) => setPhone(e.target.value.slice(0, 20))} />
      <label className="ap-check wa-consent">
        <input className="ap-box" type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>{CONSENT_TEXT}</span>
      </label>
      {error && <p className="ap-error" role="alert">{error}</p>}
      <PillButton type="submit" className="ap-wide" chip={false} disabled={!agreed || phone.trim().length < 10 || state === "busy"}>Continue</PillButton>
    </form>
  );
}
