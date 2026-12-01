"use client";
import { Glyph, jobIcon } from "./Glyph";

export type Task = { position: number; label: string; deadlineLocal: string; condition: string | null; templateId: string | null; how: string | null; guide: string | null; source: string | null;
  // Shown when a card mixes jobs for heat, rain and a cold night, like "Rain".
  tag?: string | null; when?: string | null };

// Every job on one list, with a tick each. The deck's "see all" view.
export function JobList({ tasks, ticked, onToggle }: { tasks: Task[]; ticked: Set<number>; onToggle: (position: number) => void }) {
  return (
    <ol className="ap-rows">
      {tasks.map((t) => {
        const on = ticked.has(t.position);
        return (
          <li className={`ap-row${on ? " is-done" : ""}`} key={t.position}>
            <Glyph icon={jobIcon(t.templateId, t.when)} />
            <span className="ap-row-t">{t.label}<span className="ap-row-s">By {t.deadlineLocal}{t.tag ? ` · ${t.tag}` : ""}</span></span>
            <button type="button" className="ap-tick" aria-pressed={on} aria-label={`${on ? "Mark not done" : "Mark done"}: ${t.label}`} onClick={() => onToggle(t.position)}>
              <svg viewBox="0 0 256 256" aria-hidden="true"><path d="M232.49,80.49l-128,128a12,12,0,0,1-17,0l-56-56a12,12,0,1,1,17-17L96,183,215.51,63.51a12,12,0,0,1,17,17Z" /></svg>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
