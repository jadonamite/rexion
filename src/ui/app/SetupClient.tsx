"use client";
import { useEffect, useState } from "react";
import { CopyIcon, CheckIcon } from "@phosphor-icons/react/dist/ssr";
import { SetupStepper } from "./SetupStepper";
import { PillLink } from "../kit/PillButton";
import { EggChip } from "../front/EggChip";
import { StatusModal } from "./StatusModal";
import { lastSaved, save } from "./houseKey";

// Creates the house, keeps its key on this phone, then shows the friendly link in a popup.
export function SetupClient() {
  const [done, setDone] = useState<{ link: string; path: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);
  // A phone that already has a house gets a way straight back to it.
  const [mine, setMine] = useState<{ slug: string; name: string } | null>(null);
  useEffect(() => { const m = lastSaved(); if (m) setMine({ slug: m.slug, name: m.house.name }); }, []);
  async function create(body: Record<string, unknown>) {
    try {
      const res = await fetch("/api/houses", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return typeof data.error === "string" ? data.error : "Try again in a minute.";
      save(data.slug, { id: data.id, token: data.editToken, name: data.name });
      setDone({ link: `${window.location.host}/h/${data.slug}`, path: `/h/${data.slug}`, name: data.name });
      return null;
    } catch { return "Check your connection and try again."; }
  }
  return (
    <>
      {mine && !done && (
        <a className="ap-linkbox open-saved" href={`/h/${mine.slug}`}><span>You already have <b>{mine.name}</b> on this phone</span><span className="ap-link">Open it</span></a>
      )}
      <SetupStepper submitLabel="Save my house" busyTitle="Saving your house" failTitle="Your house could not be saved" onSubmit={create} />
      {!mine && <div className="ap-actions"><a className="ap-link" href="/open">Already set up? Open your house</a></div>}
      {/* No Close here: the only way on is into the new house. */}
      <StatusModal onClose={() => { if (done) window.location.assign(done.path); }} status={done ? {
        kind: "success", title: `${done.name} is ready`, line: "Open it from this link on any phone, with your PIN", actions: (<>
          <div className="ap-linkbox ap-wide">
            <span>{done.link}</span>
            <button type="button" className="ap-icon" aria-label={copied ? "Link copied" : "Copy link"} onClick={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}${done.path}`); setCopied(true); } catch { setCopied(false); } }}>
              {copied ? <CheckIcon weight="bold" size={18} /> : <CopyIcon weight="fill" size={18} />}
            </button>
          </div>
          <PillLink href={done.path} className="ap-wide" mark={<EggChip />}>Open my house</PillLink>
        </>),
      } : null} />
    </>
  );
}
