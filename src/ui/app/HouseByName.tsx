"use client";
import { useEffect, useState } from "react";
import { HouseClient } from "./HouseClient";
import { PinInput } from "./PinInput";
import { AppLoader } from "./AppLoader";
import { StatusModal } from "./StatusModal";
import { AppCard } from "./AppShell";
import { forget, lock, readSaved, save, type SavedHouse } from "./houseKey";

// Opens a house by its name: straight in on a phone that has opened it before, otherwise ask for the PIN.
export function HouseByName({ slug }: { slug: string }) {
  const [house, setHouse] = useState<SavedHouse | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "pin" | "opening" | "open" | "missing">("loading");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = readSaved(slug);
    if (saved) { save(slug, saved); setHouse(saved); setState("open"); return; }
    fetch(`/api/h/${slug}`).then(async (r) => {
      if (r.status === 404) return setState("missing");
      const d = await r.json(); setName(d.name); setState("pin");
    }).catch(() => setState("pin"));
  }, [slug]);

  async function open(code: string) {
    setState("opening"); setError(null);
    try {
      const r = await fetch(`/api/h/${slug}/open`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: code }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "Check the four numbers and try again."); setPin(""); setState("pin"); return; }
      const h = { id: d.id, token: d.token, name: d.name }; save(slug, h); setHouse(h); setState("open");
    } catch { setError("Could not open the house. Check your connection."); setState("pin"); }
  }

  if (state === "loading") return <AppCard><AppLoader label="Opening your house" /></AppCard>;
  if (state === "missing") { window.location.reload(); return <AppCard><AppLoader label="Opening" /></AppCard>; }
  if (state === "open" && house) return <HouseClient id={house.id} token={house.token} slug={slug} onLock={() => { lock(slug, house.name); setName(house.name ?? null); setHouse(null); setPin(""); setState("pin"); }}
    onLogout={() => { forget(slug); window.location.assign("/"); }} />;
  return (
    <AppCard>
      <div className="ap-head"><h1 className="ap-title">{name ?? "Your house"}</h1><p className="ap-sub">Enter your 4-digit PIN</p></div>
      <PinInput value={pin} onChange={setPin} label="PIN" autoFocus onComplete={open} />
      <div className="ap-actions"><button type="button" className="ap-link" onClick={() => { forget(slug); window.location.assign("/"); }}>Not your phone? Log out of this house</button></div>
      <StatusModal onClose={() => setError(null)}
        status={state === "opening" ? { kind: "loading", title: "Checking your PIN" } : error ? { kind: "error", title: "That PIN did not work", line: error } : null} />
    </AppCard>
  );
}
