"use client";
import { useEffect, useRef, useState } from "react";

// The mark builds while act 1 loads, then the egg grows past the screen edges and opens onto the page.
import { EGG, clamp, ease, eggPath, markAt } from "./mark";

const BUILD = 3.0, GROW = 1.1;

export function Preloader({ ready, onDone }: { ready: boolean; onDone?: () => void }) {
  const [done, setDone] = useState(false);
  const xRef = useRef<SVGPathElement>(null);
  const ringRef = useRef<SVGPathElement>(null);
  const eggRef = useRef<SVGPathElement>(null);
  const holeRef = useRef<SVGPathElement>(null);
  const groupRef = useRef<SVGGElement>(null);
  const markGroupRef = useRef<SVGGElement>(null);
  const eggGroupRef = useRef<SVGGElement>(null);
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    document.documentElement.style.overflow = "hidden";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let growStart = 0, raf = 0;
    const place = () => {
      const size = Math.min(window.innerWidth, window.innerHeight) * 0.3;
      const k = size / 1000;
      const tr = `translate(${window.innerWidth / 2 - 500 * k} ${window.innerHeight / 2 - 500 * k}) scale(${k})`;
      for (const g of [groupRef, markGroupRef, eggGroupRef]) g.current?.setAttribute("transform", tr);
      return k;
    };
    const tick = (now: number) => {
      const k = place();
      const t = reduced ? BUILD + 1 : (now - start) / 1000;
      const m = markAt(Math.min(t, BUILD + 1));
      xRef.current?.setAttribute("d", m.x);
      ringRef.current?.setAttribute("d", m.ring);
      if (t >= BUILD + 0.4 && readyRef.current && !growStart) growStart = now;
      if (growStart) {
        if (reduced) { finish(); return; }
        const u = (now - growStart) / 1000 / GROW;
        // scale that takes the egg past the farthest screen corner
        const reach = Math.hypot(window.innerWidth, window.innerHeight) / (EGG.rx * 0.84 * k) ;
        const s = 1 + (reach - 1) * Math.pow(clamp(u), 3);
        const egg = eggPath(s, s);
        holeRef.current?.setAttribute("d", egg);
        eggRef.current?.setAttribute("d", egg);
        eggRef.current?.setAttribute("opacity", String(1 - ease((u - 0.35) / 0.65)));
        if (u >= 1) { finish(); return; }
      } else {
        eggRef.current?.setAttribute("d", m.egg);
      }
      raf = requestAnimationFrame(tick);
    };
    const finish = () => {
      document.documentElement.style.overflow = "";
      setDone(true);
      doneRef.current?.();
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); document.documentElement.style.overflow = ""; };
  }, []);

  if (done) return null;
  return (
    <div className="preloader" role="status" aria-label="Loading Rexion">
      <svg width="100%" height="100%">
        <defs>
          <mask id="pl-hole" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000">
            <rect x="-100000" y="-100000" width="200000" height="200000" fill="white" />
            <g ref={groupRef}><path ref={holeRef} fill="black" /></g>
          </mask>
        </defs>
        <g mask="url(#pl-hole)">
          <rect width="100%" height="100%" className="pl-ground" />
          <g ref={markGroupRef}>
            <mask id="pl-ring" maskUnits="userSpaceOnUse" x="-2000" y="-2000" width="5000" height="5000">
              <rect x="-2000" y="-2000" width="5000" height="5000" fill="white" />
              <path ref={ringRef} fill="black" />
            </mask>
            <path ref={xRef} className="pl-x" mask="url(#pl-ring)" />
          </g>
        </g>
        <g ref={eggGroupRef}><path ref={eggRef} className="pl-egg" /></g>
      </svg>
    </div>
  );
}
