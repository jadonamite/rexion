"use client";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { Landing } from "./Landing";
import { StillFilm } from "./StillFilm";
import { Preloader } from "./Preloader";
import { Nav } from "./Nav";
import { Facts } from "./Facts";
import "../kit/pill-button.css";
import "./front.css";

gsap.registerPlugin(ScrollTrigger);

export function FrontPage() {
  const [reduced, setReduced] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);
  const lenis = useRef<Lenis | null>(null);

  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduced(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  useEffect(() => { if (reduced) setReady(true); }, [reduced]);
  useEffect(() => { const t = setTimeout(() => setReady(true), 12000); return () => clearTimeout(t); }, []);

  // Smooth scroll drives ScrollTrigger from the GSAP ticker. Held still until the preloader opens.
  useEffect(() => {
    if (reduced !== false) return;
    window.history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    const l = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, autoRaf: false });
    lenis.current = l;
    l.on("scroll", ScrollTrigger.update);
    const raf = (t: number) => l.raf(t * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);
    l.stop();
    return () => { gsap.ticker.remove(raf); l.destroy(); lenis.current = null; };
  }, [reduced]);

  const open = () => {
    lenis.current?.start();
    ScrollTrigger.refresh();
  };

  if (reduced === null) return <div className="stage-placeholder" />;
  return (
    <>
      <Preloader ready={ready} onDone={open} />
      <Nav />
      {reduced ? <StillFilm /> : <Landing onReady={() => setReady(true)} />}
      <Facts />
    </>
  );
}
