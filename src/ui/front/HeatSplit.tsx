"use client";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

// The heat limit as a split bar: fine on the left, too hot on the right, the handle between them is the limit.
// Dragging it (or the arrow keys) shows whether tomorrow's forecast would send tonight's jobs.
const MIN = 28, MAX = 40, FORECAST = 34, TOWN = "Kano";

export function HeatSplit() {
  const [limit, setLimit] = useState(34);
  const bar = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const share = (limit - MIN) / (MAX - MIN);
  const hot = FORECAST >= limit;

  const fromPointer = (x: number) => {
    const r = bar.current?.getBoundingClientRect(); if (!r) return;
    setLimit(Math.round(MIN + Math.min(1, Math.max(0, (x - r.left) / r.width)) * (MAX - MIN)));
  };
  const down = (e: PointerEvent) => { dragging.current = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); fromPointer(e.clientX); };
  const move = (e: PointerEvent) => { if (dragging.current) fromPointer(e.clientX); };
  const up = () => { dragging.current = false; };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); setLimit((v) => Math.max(MIN + 1, v - 1)); }
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); setLimit((v) => Math.min(MAX - 1, v + 1)); }
  };

  return (
    <div className="hs">
      <div className="hs-bar" ref={bar} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="hs-seg hs-fine" style={{ flexBasis: `${share * 100}%` }}>
          {share > 0.3 && <span className="hs-name">Fine</span>}<span className="hs-val">to {limit - 1}&nbsp;°C</span>
        </div>
        <div className="hs-handle" role="slider" tabIndex={0} aria-label="Your heat limit" aria-valuemin={MIN + 1} aria-valuemax={MAX - 1} aria-valuenow={limit} aria-valuetext={`${limit} °C`} onKeyDown={key}>
          <span />
        </div>
        <div className="hs-seg hs-hot" style={{ flexBasis: `${(1 - share) * 100}%` }}>
          <span className="hs-val">{limit}&nbsp;°C+</span>{share < 0.7 && <span className="hs-name">Too hot</span>}
        </div>
      </div>
      <p className="hs-out" aria-live="polite">
        Tomorrow in {TOWN}: {FORECAST}&nbsp;°C. {hot ? "That reaches your limit, so tonight’s jobs go out." : "That stays under your limit, so there is nothing to do."}
      </p>
      <p className="hs-help">Drag the line to try your own limit</p>
    </div>
  );
}
