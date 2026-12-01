"use client";
import type { ReactNode } from "react";
import { Modal } from "./Modal";
import { AppLoader } from "./AppLoader";
import { PillButton } from "../kit/PillButton";

export type Status =
  | { kind: "loading"; title: string; line?: string }
  | { kind: "success" | "error"; title: string; line?: string; actions?: ReactNode };

// One popup for an action's three moments: working (the mark builds, can't be dismissed),
// done (a whole egg) and failed (a cracked egg). Without actions it offers a single Close.
export function StatusModal({ status, onClose }: { status: Status | null; onClose: () => void }) {
  const loading = status?.kind === "loading";
  return (
    <Modal open={status !== null} title={status?.title ?? ""} onClose={onClose} locked={loading} hideTitle>
      {status && (
        <div className={`ap-status is-${status.kind}`} role={status.kind === "error" ? "alert" : undefined}>
          {loading
            ? <AppLoader />
            : <img className="ap-status-egg" src={status.kind === "success" ? "/egg-whole.webp" : "/egg-cracked-sm.webp"} alt="" width={61} height={80} />}
          <h2 className="ap-status-title">{status.title}</h2>
          {status.line && <p className="ap-sub">{status.line}</p>}
          {!loading && (
            <div className="ap-actions">
              {status.actions ?? <PillButton className="ap-wide" chip={false} onClick={onClose}>Close</PillButton>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
