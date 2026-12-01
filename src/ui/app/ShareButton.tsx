"use client";
import { useState } from "react";
import { PillButton } from "../kit/PillButton";
import { EggChip } from "../front/EggChip";

// Uses the phone's share sheet where there is one, otherwise copies the link.
export function ShareButton({ title, text }: { title: string; text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) { await navigator.share({ title, text, url }); return; }
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setState("failed");
    }
  }
  return (
    <>
      <PillButton onClick={share} variant="ghost" className="ap-wide" mark={<EggChip />}>Send to a worker</PillButton>
      <p className="ap-quiet" role="status" aria-live="polite">
        {state === "copied" ? "Link copied. Paste it into WhatsApp or a text message." : state === "failed" ? "Could not copy. Copy the address from the browser bar instead." : "Anyone with this link can open the card"}
      </p>
    </>
  );
}
