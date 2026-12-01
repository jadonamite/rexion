"use client";
import { useRef } from "react";

// Four boxes for a 4-digit PIN: typing moves to the next box, Backspace goes back, pasting fills all four.
export function PinInput({ value, onChange, label, autoFocus = false, onComplete }: { value: string; onChange: (v: string) => void; label: string; autoFocus?: boolean; onComplete?: (v: string) => void }) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const set = (next: string) => { const v = next.replace(/\D/g, "").slice(0, 4); onChange(v); if (v.length === 4) onComplete?.(v); return v; };
  return (
    <div className="pin" role="group" aria-label={label}>
      {[0, 1, 2, 3].map((i) => (
        <input key={i} ref={(el) => { boxes.current[i] = el; }} className="pin-box" inputMode="numeric" autoComplete="one-time-code" maxLength={1}
          aria-label={`${label}, digit ${i + 1}`} autoFocus={autoFocus && i === 0} value={value[i] ?? ""}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => { const d = e.target.value.replace(/\D/g, "").slice(-1); if (!d) return; const v = set((value.slice(0, i) + d + value.slice(i + 1)).slice(0, 4)); boxes.current[Math.min(3, v.length)]?.focus(); }}
          onKeyDown={(e) => { if (e.key === "Backspace") { e.preventDefault(); const at = value[i] ? i : Math.max(0, i - 1); set(value.slice(0, at) + value.slice(at + 1)); boxes.current[at]?.focus(); } }}
          onPaste={(e) => { e.preventDefault(); const v = set(e.clipboardData.getData("text")); boxes.current[Math.min(3, v.length)]?.focus(); }} />
      ))}
    </div>
  );
}
