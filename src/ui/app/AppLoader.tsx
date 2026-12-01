"use client";
import { useEffect, useId, useRef } from "react";
import { markAt } from "../front/mark";

// The mark building itself, on a loop, while a page or action is loading.
export function AppLoader({ label }: { label?: string }) {
  const mid = `loader-ring-${useId().replace(/[^\w-]/g, "")}`;
  const x = useRef<SVGPathElement>(null), ring = useRef<SVGPathElement>(null), egg = useRef<SVGPathElement>(null);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0; const start = performance.now();
    const tick = (now: number) => {
      const t = reduce ? 4 : ((now - start) / 1000) % 3.4;
      const m = markAt(Math.min(t, 2.6));
      x.current?.setAttribute("d", m.x); ring.current?.setAttribute("d", m.ring); egg.current?.setAttribute("d", m.egg);
      if (!reduce) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="ap-loader" role="status" aria-live="polite">
      <svg viewBox="0 0 1000 1000" aria-hidden="true">
        <defs><mask id={mid} maskUnits="userSpaceOnUse" x="-1000" y="-1000" width="3000" height="3000"><rect x="-1000" y="-1000" width="3000" height="3000" fill="white" /><path ref={ring} fill="black" /></mask></defs>
        <path ref={x} className="ap-x" mask={`url(#${mid})`} />
        <path ref={egg} className="ap-egg" />
      </svg>
      {label && <p className="ap-quiet">{label}</p>}
    </div>
  );
}
