"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { HandSwipeLeftIcon, InfoIcon, SpeakerHighIcon, StopIcon } from "@phosphor-icons/react/dist/ssr";
import { PillButton } from "../kit/PillButton";
import { EggChip } from "../front/EggChip";
import { jobIcon } from "./Glyph";
import { JobList, type Task } from "./JobList";
import { canSpeak, speak, stopSpeaking } from "./speak";

const SWIPE = 90;

// Tonight's jobs as a deck of cards: the next job due on top, tap to flip for how and why,
// Done (or swipe right) ticks it, Next (or swipe left) sends it to the back. Ticks are saved on the card.
export function JobDeck({ token, tasks, done }: { token: string; tasks: Task[]; done: number[] }) {
  const [ticked, setTicked] = useState(() => new Set(done));
  const [queue, setQueue] = useState(() => tasks.map((t) => t.position));
  const [flipped, setFlipped] = useState(false);
  const [leaving, setLeaving] = useState<"done" | "next" | null>(null);
  const [view, setView] = useState<"deck" | "list">("deck");
  const [error, setError] = useState(false);
  const [talking, setTalking] = useState(false);
  const [voice, setVoice] = useState(false);
  const [dx, setDx] = useState(0);
  // Until the worker first moves a card, the top card tugs left now and then to show the deck slides.
  const [nudge, setNudge] = useState(false);
  const [touched, setTouched] = useState(false);
  const drag = useRef<{ x: number; moved: boolean } | null>(null);
  const byPos = new Map(tasks.map((t) => [t.position, t]));
  const deck = queue.filter((p) => !ticked.has(p));
  const top = deck.length ? byPos.get(deck[0]) : undefined;

  useEffect(() => { setVoice(canSpeak()); return () => stopSpeaking(); }, []);
  const many = deck.length > 1;
  useEffect(() => {
    if (touched || !many || view !== "deck" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let off = 0;
    const tug = () => { setNudge(true); off = window.setTimeout(() => setNudge(false), 1100); };
    const first = window.setTimeout(tug, 900), every = window.setInterval(tug, 5200);
    return () => { clearTimeout(first); clearInterval(every); clearTimeout(off); setNudge(false); };
  }, [touched, many, view]);

  async function toggle(position: number) {
    const next = !ticked.has(position);
    const apply = (on: boolean) => setTicked((s) => { const n = new Set(s); if (on) n.add(position); else n.delete(position); return n; });
    apply(next); setError(false);
    try {
      const res = await fetch(`/api/cards/${token}/tasks/${position}`, { method: next ? "POST" : "DELETE" });
      if (!res.ok) throw new Error();
    } catch { apply(!next); setError(true); }
  }

  // Animate the top card away, then tick it or move it to the back.
  function send(kind: "done" | "next") {
    if (!top || leaving) return;
    setTouched(true);
    stopSpeaking(); setTalking(false);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setLeaving(kind);
    setTimeout(() => {
      if (kind === "done") toggle(top.position);
      else setQueue((q) => [...q.filter((p) => p !== top.position), top.position]);
      setLeaving(null); setFlipped(false); setDx(0);
    }, reduce ? 0 : 280);
  }

  function readAloud() {
    if (!top) return;
    if (talking) { stopSpeaking(); setTalking(false); return; }
    const text = flipped
      ? [top.how ?? top.guide, top.condition].filter(Boolean).join(" ") || `${top.label}. By ${top.deadlineLocal}.`
      : `${top.label}. By ${top.deadlineLocal}.`;
    setTalking(true);
    speak(text, () => setTalking(false));
  }

  const down = (e: PointerEvent) => { if ((e.target as HTMLElement).closest("button")) return; setTouched(true); drag.current = { x: e.clientX, moved: false }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => { const d = drag.current; if (!d) return; const x = e.clientX - d.x; if (Math.abs(x) > 6) d.moved = true; setDx(x); };
  const up = () => {
    const d = drag.current; drag.current = null; if (!d) return;
    if (!d.moved) { setFlipped((f) => !f); stopSpeaking(); setTalking(false); setDx(0); return; }
    if (dx > SWIPE) send("done"); else if (dx < -SWIPE) send("next"); else setDx(0);
  };

  const doneCount = ticked.size;
  const listLink = (
    <button type="button" className="ap-link" onClick={() => setView(view === "deck" ? "list" : "deck")}>
      {view === "deck" ? `See all jobs${doneCount ? `, ${doneCount} done` : ""}` : "Back to the cards"}
    </button>
  );

  if (view === "list") return (
    <div className="jd">
      <p className="ap-label" aria-live="polite">{doneCount} of {tasks.length} done</p>
      <JobList tasks={tasks} ticked={ticked} onToggle={toggle} />
      {error && <p className="ap-error" role="alert">Could not save that tick. Check your connection and try again.</p>}
      <div className="ap-actions">{listLink}</div>
    </div>
  );

  if (!top) return (
    <div className="jd">
      <div className="jd-empty">
        <p className="jd-empty-title">All jobs done</p>
        <p className="ap-sub">Every job on this card is ticked.</p>
      </div>
      <div className="ap-actions">{listLink}</div>
    </div>
  );

  const Icon = jobIcon(top.templateId, top.when);
  const n = tasks.findIndex((t) => t.position === top.position) + 1;
  return (
    <div className="jd">
      <div className="jd-stack">
        {deck.slice(1, 3).reverse().map((p, i, arr) => {
          const t = byPos.get(p)!; const depth = arr.length - i;
          return <div key={p} className="jd-card jd-under" style={{ ["--d" as string]: depth }} aria-hidden="true"><div className="jd-face jd-front"><span className="jd-due">By {t.deadlineLocal}</span></div></div>;
        })}
        <div key={top.position} className={`jd-card jd-top${leaving ? ` is-${leaving}` : ""}${dx ? " is-dragging" : ""}${nudge && !flipped ? " is-nudge" : ""}`}
          style={dx && !leaving ? { transform: `translateX(${dx}px) rotate(${dx / 18}deg)` } : undefined}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setDx(0); }}
          tabIndex={0} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setFlipped((f) => !f); } }}
          role="group" aria-roledescription="job card" aria-label={`Job ${n} of ${tasks.length}: ${top.label}, by ${top.deadlineLocal}`}>
          <div className={`jd-flip${flipped ? " is-flipped" : ""}`}>
            <div className="jd-face jd-front" aria-hidden={flipped}>
              <div className="jd-rule"><span>Job {n} of {tasks.length}{top.tag ? ` · ${top.tag}` : ""}</span>{voice && <SpeakButton talking={talking} onClick={readAloud} />}</div>
              <span className="jd-icon" aria-hidden="true"><Icon weight="fill" size={34} /></span>
              <span className="jd-due">By {top.deadlineLocal}</span>
              <p className="jd-label">{top.label}</p>
              {/* Always shown, so the hint does not depend on the tug animation. */}
              <span className="jd-hint">{many
                ? <><HandSwipeLeftIcon weight="fill" size={18} aria-hidden="true" className="jd-swipe" />Swipe for the next job · tap to see how</>
                : "Tap the card to see how"}</span>
            </div>
            <div className="jd-face jd-back" aria-hidden={!flipped}>
              <div className="jd-rule"><span>How to do it</span>
                <span className="jd-tools">
                  {!top.how && top.guide && <InfoHold text={`From the guide${top.source ? `: ${top.source}` : ""}. Your farm can write its own way in settings.`} />}
                  {voice && <SpeakButton talking={talking} onClick={readAloud} />}
                </span>
              </div>
              {/* The farm's own words first; where the farm wrote none, the guide's line, with its source behind the info button. */}
              <p className="jd-how">{top.how ?? top.guide ?? "Do this job the way your farm usually does it, before the time on the front."}</p>
              {top.condition && <p className="jd-note">{top.condition}</p>}
              <span className="jd-hint">Tap to turn back</span>
            </div>
          </div>
        </div>
      </div>

      <div className="ap-actions">
        <PillButton className="ap-wide" onClick={() => send("done")} mark={<EggChip />}>Done</PillButton>
        {deck.length > 1 && <button type="button" className="ap-link" onClick={() => send("next")}>Next job</button>}
        {error && <p className="ap-error" role="alert">Could not save that tick. Check your connection and try again.</p>}
        {listLink}
      </div>
    </div>
  );
}

// Where a line came from: shown while the button is held, or toggled by a tap or the keyboard.
function InfoHold({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const held = useRef(0);
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return (
    <span className="jd-info-wrap">
      <button type="button" className="jd-speak" aria-label="Where this comes from" aria-expanded={open}
        onPointerDown={(e) => { stop(e); held.current = Date.now(); setOpen(true); }}
        onPointerUp={(e) => { stop(e); if (Date.now() - held.current > 400) setOpen(false); }}
        onPointerLeave={() => { if (held.current && Date.now() - held.current > 400) setOpen(false); }}
        onPointerCancel={() => setOpen(false)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); stop(e); setOpen((o) => !o); } if (e.key === "Escape") setOpen(false); }}
        onBlur={() => setOpen(false)} onClick={stop}>
        <InfoIcon weight="fill" size={18} />
      </button>
      {open && <span className="jd-info" role="status">{text}</span>}
    </span>
  );
}

function SpeakButton({ talking, onClick }: { talking: boolean; onClick: () => void }) {
  return (
    <button type="button" className="jd-speak" aria-label={talking ? "Stop reading" : "Read this card aloud"} aria-pressed={talking}
      onClick={(e) => { e.stopPropagation(); onClick(); }}>
      {talking ? <StopIcon weight="fill" size={18} /> : <SpeakerHighIcon weight="fill" size={18} />}
    </button>
  );
}
