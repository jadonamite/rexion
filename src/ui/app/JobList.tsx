"use client";
import { useState } from "react";
import { Glyph, jobIcon } from "./Glyph";

type Task = { position: number; label: string; deadlineLocal: string; condition: string | null; templateId: string | null };

// Tonight's jobs; the worker ticks each one as it is done and the tick is saved on the card.
export function JobList({ token, date, tasks, done }: { token: string; date: string; tasks: Task[]; done: number[] }) {
  const [ticked, setTicked] = useState(() => new Set(done));
  const [error, setError] = useState(false);
  async function toggle(position: number) {
    const next = !ticked.has(position);
    const apply = (on: boolean) => setTicked((s) => { const n = new Set(s); if (on) n.add(position); else n.delete(position); return n; });
    apply(next); setError(false);
    try {
      const res = await fetch(`/api/cards/${token}/tasks/${position}`, { method: next ? "POST" : "DELETE" });
      if (!res.ok) throw new Error();
    } catch { apply(!next); setError(true); }
  }
  return (
    <>
      <p className="ap-label" aria-live="polite">{ticked.size} of {tasks.length} done</p>
      <ol className="ap-rows">
        {tasks.map((t) => {
          const on = ticked.has(t.position);
          return (
            <li className={`ap-row${on ? " is-done" : ""}`} key={t.position}>
              <Glyph icon={jobIcon(t.templateId)} />
              <span className="ap-row-t">{t.label}<span className="ap-row-s">By {t.deadlineLocal}</span></span>
              <button type="button" className="ap-tick" aria-pressed={on} aria-label={`${on ? "Mark not done" : "Mark done"}: ${t.label}`} onClick={() => toggle(t.position)}>
                <svg viewBox="0 0 256 256" aria-hidden="true"><path d="M232.49,80.49l-128,128a12,12,0,0,1-17,0l-56-56a12,12,0,1,1,17-17L96,183,215.51,63.51a12,12,0,0,1,17,17Z" /></svg>
              </button>
            </li>
          );
        })}
      </ol>
      {error && <p className="ap-error" role="alert">Could not save that tick. Check your connection and try again.</p>}
    </>
  );
}
