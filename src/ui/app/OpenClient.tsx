"use client";
import { useEffect, useState } from "react";
import { PillButton } from "../kit/PillButton";
import { EggChip } from "../front/EggChip";
import { StatusModal, type Status } from "./StatusModal";
import { lastSaved } from "./houseKey";
import { slugify } from "../../core/slug";

// Finds a house by its name, then hands over to the PIN screen.
export function OpenClient() {
  const [name, setName] = useState("");
  const [status, setStatus] = useState<Status | null>(null);
  const [saved, setSaved] = useState<{ slug: string; name: string } | null>(null);
  useEffect(() => { const s = lastSaved(); if (s) setSaved({ slug: s.slug, name: s.house.name }); }, []);
  const slug = slugify(name);

  async function find() {
    if (slug.length < 3) return;
    setStatus({ kind: "loading", title: "Finding your house" });
    try {
      const r = await fetch(`/api/h/${slug}`);
      if (r.status === 404) return setStatus({ kind: "error", title: "No house by that name", line: "Check the spelling, the way you typed it when you set it up." });
      if (!r.ok) throw new Error();
      window.location.assign(`/h/${slug}`);
    } catch { setStatus({ kind: "error", title: "Could not look for your house", line: "Check your connection and try again." }); }
  }

  return (
    <>
      <div className="ap-head"><h1 className="ap-title">Open your house</h1><p className="ap-sub">Type its name, then enter your PIN</p></div>
      {saved && (
        <a className="ap-linkbox open-saved" href={`/h/${saved.slug}`}>
          <span>This phone has <b>{saved.name}</b></span><span className="ap-link">Open it</span>
        </a>
      )}
      <form className="ap-group" onSubmit={(e) => { e.preventDefault(); find(); }}>
        <label className="st-q" htmlFor="open-name">What is your farm called?</label>
        <input id="open-name" className="ap-input" value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} placeholder="Like Ade Poultry" autoComplete="off" autoFocus={!saved} />
        <div className="ap-actions"><PillButton type="submit" className="ap-wide" disabled={slug.length < 3} mark={<EggChip />}>Open</PillButton></div>
      </form>
      <div className="ap-actions"><a className="ap-link" href="/setup">New here? Set up your house</a></div>
      <StatusModal status={status} onClose={() => setStatus(null)} />
    </>
  );
}
