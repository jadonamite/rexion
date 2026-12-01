"use client";
import { useState } from "react";
import { CopyIcon, CheckIcon } from "@phosphor-icons/react/dist/ssr";
import { SetupStepper } from "./SetupStepper";
import { PillLink } from "../kit/PillButton";
import { EggChip } from "../front/EggChip";
import { save } from "./houseKey";

// Creates the house, keeps its key on this phone, then shows the friendly link.
export function SetupClient() {
  const [done, setDone] = useState<{ link: string; path: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);
  async function create(body: Record<string, unknown>) {
    try {
      const res = await fetch("/api/houses", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return typeof data.error === "string" ? data.error : "Your house could not be saved. Try again.";
      save(data.slug, { id: data.id, token: data.editToken, name: data.name });
      setDone({ link: `${window.location.host}/h/${data.slug}`, path: `/h/${data.slug}`, name: data.name });
      return null;
    } catch { return "Your house could not be saved. Check your connection and try again."; }
  }
  if (done) return (
    <>
      <div className="ap-head">
        <h1 className="ap-title">{done.name} is ready</h1>
        <p className="ap-sub">Open it from this link on any phone, with your PIN</p>
      </div>
      <div className="ap-linkbox">
        <span>{done.link}</span>
        <button type="button" className="ap-icon" aria-label={copied ? "Link copied" : "Copy link"} onClick={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}${done.path}`); setCopied(true); } catch { setCopied(false); } }}>
          {copied ? <CheckIcon weight="bold" size={18} /> : <CopyIcon weight="fill" size={18} />}
        </button>
      </div>
      <div className="ap-actions"><PillLink href={done.path} className="ap-wide" mark={<EggChip />}>Open my house</PillLink></div>
    </>
  );
  return <SetupStepper submitLabel="Save my house" onSubmit={create} />;
}
