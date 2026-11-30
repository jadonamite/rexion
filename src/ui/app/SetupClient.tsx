"use client";
import { useState } from "react";
import { SetupStepper } from "./SetupStepper";
import { PillLink } from "../kit/PillButton";
import { EggChip } from "../front/EggChip";

// Creates the house, then hands over the private link that is the only way back to it.
export function SetupClient() {
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  async function create(body: Record<string, unknown>) {
    try {
      const res = await fetch("/api/houses", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return typeof data.error === "string" ? data.error : "Your house could not be saved. Try again.";
      setLink(`${window.location.origin}/house/${data.id}#${data.editToken}`);
      return null;
    } catch { return "Your house could not be saved. Check your connection and try again."; }
  }
  if (link) return (
    <>
      <div className="ap-head">
        <h1 className="ap-title">Your house is ready</h1>
        <p className="ap-sub">Save this link, it is the only way back to your house</p>
      </div>
      <p className="ap-key">{link}</p>
      <div className="ap-actions">
        <PillLink href={link} className="ap-wide" mark={<EggChip />}>Open my house</PillLink>
        <button type="button" className="ap-link" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch { setCopied(false); } }}>{copied ? "Link copied" : "Copy link"}</button>
      </div>
    </>
  );
  return <SetupStepper submitLabel="Save my house" onSubmit={create} />;
}
