"use client";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

// A time picker in the curved-strip style: the time large on top (type over either number),
// then an hour row and a minute row lying on a soft curved strip, the chosen value in a solid circle.
// Tap a number, drag a row, or use the arrow keys. Hours listed in `blocked` are faded and skipped.
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const pad = (n: number) => String(n).padStart(2, "0");
const GAP = 56, BEND = 2.4, SIZE = 48;

function Strip({ width }: { width: number }) {
  // The band follows the same curve as the numbers: y = d² · BEND at x = d · GAP from the centre.
  if (!width) return null;
  const cx = width / 2, mid = 12 + SIZE / 2, half = 30, pts: string[] = [], back: string[] = [];
  for (let x = -40; x <= width + 40; x += 8) {
    const d = (x - cx) / GAP, y = mid + d * d * BEND;
    pts.push(`${x},${y - half}`); back.unshift(`${x},${y + half}`);
  }
  return <svg className="tw-strip" width={width} height={140} aria-hidden="true"><polygon points={[...pts, ...back].join(" ")} /></svg>;
}

function Row({ label, values, value, onChange, blocked, format }: {
  label: string; values: number[]; value: number; onChange: (v: number) => void; blocked?: (v: number) => boolean; format: (v: number) => string;
}) {
  const at = Math.max(0, values.indexOf(value));
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const press = useRef<{ x: number; start: number; dragging: boolean; tap: number | null } | null>(null);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth)); ro.observe(el); setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const pick = (i: number) => {
    const n = values.length, step = i >= at ? 1 : -1, start = Math.max(0, Math.min(n - 1, i));
    for (let j = start; j >= 0 && j < n; j += step) if (!blocked?.(values[j])) { onChange(values[j]); return; }
    for (let j = start; j >= 0 && j < n; j -= step) if (!blocked?.(values[j])) { onChange(values[j]); return; }
  };
  const move = (d: number) => { for (let j = at + d; j >= 0 && j < values.length; j += d) if (!blocked?.(values[j])) { onChange(values[j]); return; } };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); move(1); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); move(-1); }
    else if (e.key === "Home") { e.preventDefault(); pick(0); }
    else if (e.key === "End") { e.preventDefault(); pick(values.length - 1); }
  };
  // A press becomes a drag only after the finger moves; otherwise it is a tap on the number under it.
  const down = (e: PointerEvent) => {
    const hit = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
    press.current = { x: e.clientX, start: at, dragging: false, tap: hit ? Number(hit.dataset.i) : null };
  };
  const over = (e: PointerEvent) => {
    const p = press.current; if (!p) return;
    const dx = p.x - e.clientX;
    if (!p.dragging && Math.abs(dx) > 6) { p.dragging = true; box.current?.setPointerCapture(e.pointerId); }
    if (p.dragging) { const i = p.start + Math.round(dx / GAP); if (i !== at) pick(i); }
  };
  const up = () => { const p = press.current; press.current = null; if (p && !p.dragging && p.tap !== null) pick(p.tap); };
  return (
    <div ref={box} className="tw-row" role="slider" tabIndex={0} aria-label={label} aria-valuemin={values[0]} aria-valuemax={values[values.length - 1]} aria-valuenow={value} aria-valuetext={format(value)}
      onKeyDown={onKey} onPointerDown={down} onPointerMove={over} onPointerUp={up} onPointerCancel={() => { press.current = null; }}>
      <Strip width={width} />
      <span className="tw-ring" aria-hidden="true" />
      {values.map((v, i) => {
        const d = i - at, off = Math.abs(d);
        if (off > 5) return null;
        return (
          <span key={v} data-i={i} aria-hidden="true" className={`tw-item${d === 0 ? " is-on" : ""}${blocked?.(v) ? " is-blocked" : ""}`}
            style={{ transform: `translate(calc(-50% + ${d * GAP}px), ${off * off * BEND}px)`, opacity: d === 0 ? 1 : Math.max(0, 1 - off * 0.17) }}>{format(v)}</span>
        );
      })}
    </div>
  );
}

// One of the two big numbers: shows the value, and can be typed over.
function Digits({ label, value, max, onCommit }: { label: string; value: number; max: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState(pad(value));
  useEffect(() => setText(pad(value)), [value]);
  const commit = () => { const n = Number(text); if (text !== "" && Number.isFinite(n)) onCommit(Math.min(max, Math.max(0, Math.round(n)))); else setText(pad(value)); };
  return (
    <input className="tw-digits" aria-label={label} inputMode="numeric" maxLength={2} value={text}
      onFocus={(e) => e.currentTarget.select()} onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 2))}
      onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); (e.currentTarget as HTMLInputElement).blur(); } }} />
  );
}

export function TimeWheel({ value, onChange, minuteStep = 5, blockedHour }: {
  value: string; onChange: (value: string) => void; minuteStep?: number; blockedHour?: (h: number) => boolean;
}) {
  const [h, m] = (value || "06:00").split(":").map(Number);
  const minutes = Array.from({ length: 60 / minuteStep }, (_, i) => i * minuteStep);
  const nearestMinute = (x: number) => minutes.reduce((best, v) => (Math.abs(v - x) < Math.abs(best - x) ? v : best), 0);
  const mm = nearestMinute(m);
  const safeHour = (x: number) => { if (!blockedHour?.(x)) return x; for (let k = 1; k < 24; k++) { if (x + k < 24 && !blockedHour(x + k)) return x + k; if (x - k >= 0 && !blockedHour(x - k)) return x - k; } return x; };
  return (
    <div className="tw">
      <p className="tw-time">
        <Digits label="Hour" value={h} max={23} onCommit={(n) => onChange(`${pad(safeHour(n))}:${pad(mm)}`)} />
        <span className="tw-colon" aria-hidden="true">:</span>
        <Digits label="Minute" value={mm} max={59} onCommit={(n) => onChange(`${pad(h)}:${pad(nearestMinute(n))}`)} />
      </p>
      <p className="tw-hint">Type a time, or tap and drag below</p>
      <p className="tw-cap">Hour</p>
      <Row label="Hour" values={HOURS} value={h} format={pad} blocked={blockedHour} onChange={(nh) => onChange(`${pad(nh)}:${pad(mm)}`)} />
      <p className="tw-cap">Minute</p>
      <Row label="Minute" values={minutes} value={mm} format={pad} onChange={(nm) => onChange(`${pad(h)}:${pad(nm)}`)} />
    </div>
  );
}
