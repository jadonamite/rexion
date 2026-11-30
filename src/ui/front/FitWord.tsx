"use client";
import { useEffect, useRef } from "react";

// A single word sized so it spans the screen from edge to edge, less the gutter.
export function FitWord({ text, className, gutter = 32, phoneGutter = 16 }: { text: string; className?: string; gutter?: number; phoneGutter?: number }) {
  const box = useRef<HTMLParagraphElement>(null);
  const word = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = box.current, w = word.current; if (!el || !w) return;
    const fit = () => {
      el.style.fontSize = "100px";
      const g = window.innerWidth < 600 ? phoneGutter : gutter;
      el.style.fontSize = `${(100 * (el.clientWidth - g * 2)) / w.getBoundingClientRect().width}px`;
    };
    fit();
    document.fonts?.ready.then(fit);
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [gutter, phoneGutter]);
  return <p ref={box} className={className} aria-hidden="true"><span ref={word}>{text}</span></p>;
}
