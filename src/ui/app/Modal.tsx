"use client";
import { useEffect, useRef, type ReactNode } from "react";

// A centred dialog on a dimmed backdrop. Escape or a click outside closes it.
export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Open with nothing highlighted unless a field asked for focus (like a new job's name).
      if (document.activeElement?.classList.contains("tw-digits")) d.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} tabIndex={-1} className="ap-modal" aria-label={title} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && <div className="ap-modal-in"><p className="ap-modal-title">{title}</p>{children}</div>}
    </dialog>
  );
}
