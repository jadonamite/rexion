"use client";
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { PillLink } from "../kit/PillButton";
import { EggChip } from "./EggChip";
import { FitWord } from "./FitWord";
import { HeatSplit } from "./HeatSplit";
import { loadFrames, nearest, onFrame, store } from "./frames";

gsap.registerPlugin(ScrollTrigger);

// Where the filmed egg sits in the first and last night frames (fractions of the 1280x720 frame),
// and how much of the rendered frame the whole egg fills.
const FIRST_EGG = { x: 0.5, y: 0.575, h: 0.461 }, LAST_EGG_X = 0.704, RENDER_EGG_H = 0.351;
// The rendered egg at the end is drawn at this share of its hero size, across the line where the light page starts.
const END_SCALE = 0.72;

const JOBS = [
  { due: "06:00", task: "Check the drinking water supply" },
  { due: "06:30", task: "Check ventilation and fans" },
  { due: "06:45", task: "Check humidity before misting" },
];

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function Landing({ onReady }: { onReady?: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const filmCv = useRef<HTMLCanvasElement>(null);
  const eggCv = useRef<HTMLCanvasElement>(null);
  // a: night frame; heat: 1 once the heat film plays; b: heat frame; film: film opacity;
  // hero: rendered egg in the hero; end: rendered egg across the light page
  const s = useRef({ a: 0, heat: 0, b: 0, film: 0, hero: 1, end: 0, dirty: true });
  const readyCb = useRef(onReady);
  readyCb.current = onReady;

  useEffect(() => {
    loadFrames().then(() => readyCb.current?.());
    return onFrame(() => { s.current.dirty = true; });
  }, []);

  useEffect(() => {
    const root = stage.current; if (!root) return;
    const tall = () => window.innerWidth / window.innerHeight < 0.9;

    // Cover-fit of a 1280x720 frame; the crop keeps `focus` (0..1 across the frame) in view.
    const cover = (W: number, H: number, focus: number) => {
      const k = Math.max(W / 1280, H / 720), w = 1280 * k, h = 720 * k;
      return { w, h, x: clamp(W / 2 - focus * w, W - w, 0), y: (H - h) / 2 };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (const c of [filmCv.current, eggCv.current]) {
        if (!c) continue;
        c.width = Math.round(window.innerWidth * dpr); c.height = Math.round(window.innerHeight * dpr);
      }
      // half the end egg's height, so the light page's text starts below it
      const c = cover(window.innerWidth, window.innerHeight, 0.5);
      root.style.setProperty("--egg-half", `${(FIRST_EGG.h * c.h * END_SCALE) / 2}px`);
      root.style.setProperty("--egg-line", `${c.y + FIRST_EGG.y * c.h}px`);
      s.current.dirty = true;
    };

    const drawEgg = (e: CanvasRenderingContext2D, W: number, H: number, scale: number, alpha: number, shadow: number) => {
      if (alpha <= 0 || !store.egg) return;
      const c = cover(W, H, 0.5);
      const eh = FIRST_EGG.h * c.h * scale, cx = c.x + FIRST_EGG.x * c.w, cy = c.y + FIRST_EGG.y * c.h;
      const S = (1.06 * eh) / RENDER_EGG_H;
      if (shadow > 0) {
        const ew = eh * 0.78;
        e.save();
        e.translate(cx, cy + eh * 0.49); e.scale(1, 0.16);
        const g = e.createRadialGradient(0, 0, 0, 0, 0, ew * 0.72);
        g.addColorStop(0, `rgba(0,0,0,${0.75 * shadow})`); g.addColorStop(1, "rgba(0,0,0,0)");
        e.fillStyle = g; e.beginPath(); e.arc(0, 0, ew * 0.72, 0, Math.PI * 2); e.fill();
        e.restore();
      }
      e.globalAlpha = alpha;
      e.drawImage(store.egg, cx - S / 2, cy - S / 2, S, S);
      e.globalAlpha = 1;
    };

    const draw = () => {
      const st = s.current;
      const f = filmCv.current?.getContext("2d"), e = eggCv.current?.getContext("2d");
      if (!f || !e) return;
      const W = f.canvas.width, H = f.canvas.height;

      f.clearRect(0, 0, W, H);
      if (st.film > 0) {
        // night film first, then the heat film on the same camera (full screen, centred on the egg)
        const img = st.heat ? nearest(store.heat, Math.round(clamp(st.b, 0, 94))) : nearest(store.night, Math.round(st.a));
        const focus = st.heat ? 0.55 : 0.5 + (LAST_EGG_X - 0.5) * (tall() ? 1 : 0.55) * (st.a / 94);
        if (img) {
          const c = cover(W, H, focus);
          f.globalAlpha = st.film; f.drawImage(img, c.x, c.y, c.w, c.h); f.globalAlpha = 1;
        }
      }

      e.clearRect(0, 0, W, H);
      drawEgg(e, W, H, 1, st.hero, st.hero * (1 - st.film));
      drawEgg(e, W, H, END_SCALE, st.end, 0);
    };

    const tick = () => { if (s.current.dirty) { s.current.dirty = false; draw(); } };
    gsap.ticker.add(tick);
    resize();
    window.addEventListener("resize", resize);

    const ctx = gsap.context(() => {
      const q = gsap.utils.selector(root);
      const st = s.current;
      const dirty = () => { st.dirty = true; };
      const vh = (n: number) => () => (window.innerHeight * n) / 100;
      const nav = document.querySelector(".site-nav");

      gsap.set(q(".scene"), { autoAlpha: 0 });
      gsap.set(q(".job-line"), { opacity: 0.3 });
      gsap.set(q(".light"), { yPercent: 101 });
      gsap.set(q(".light-in"), { autoAlpha: 0 });

      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: { trigger: root, start: "top top", end: () => `+=${window.innerHeight * 9}`, pin: true, scrub: 0.6, invalidateOnRefresh: true },
        onUpdate: dirty,
      });

      // Hero: the type, specs and dock leave; the night film comes up and the rendered egg dissolves into the filmed one.
      tl.to(q(".hero-word"), { y: vh(-10), autoAlpha: 0, duration: 1.4, ease: "power2.in" }, 0.15)
        .to(q(".hero-ui"), { autoAlpha: 0, duration: 0.7 }, 0)
        .to(q(".hero-ground"), { autoAlpha: 0, duration: 1.2 }, 0.6)
        .to(st, { film: 1, duration: 1.2, onUpdate: dirty }, 0.6)
        .to(st, { hero: 0, duration: 0.7, onUpdate: dirty }, 1.8)
        .to(q(".shade"), { autoAlpha: 1, duration: 1 }, 2.2);

      // Every evening: the egg goes down the aisle at night.
      tl.to(st, { a: 94, duration: 6, onUpdate: dirty }, 2.6)
        .to(q(".s-evening"), { autoAlpha: 1, duration: 0.5 }, 3)
        .to(q(".s-evening"), { autoAlpha: 0, duration: 0.4 }, 8.3);

      // Too hot: the heat film runs on the same camera through the glare and cracks to the burst.
      tl.set(st, { heat: 1, b: 0, onComplete: dirty }, 8.6)
        .to(st, { b: 80, duration: 4.4, onUpdate: dirty }, 8.6)
        .to(q(".s-hot"), { autoAlpha: 1, duration: 0.5 }, 8.9)
        .to(q(".s-hot"), { autoAlpha: 0, duration: 0.4 }, 12.8);

      // Ready: the heat film runs backwards until the egg is whole; tonight's jobs light up one by one.
      tl.to(st, { b: 10, duration: 4.4, onUpdate: dirty }, 13.2)
        .to(q(".s-ready"), { autoAlpha: 1, duration: 0.5 }, 13.3);
      q(".job-line").forEach((row, i) => tl.to(row, { opacity: 1, duration: 0.3 }, 14 + i * 1.1));
      tl.to(q(".s-ready"), { autoAlpha: 0, duration: 0.4 }, 17.8);

      // The film gives way to the studio again; the egg settles where the hero had it, across the line where the light page begins.
      tl.to(st, { film: 0, duration: 0.8, onUpdate: dirty }, 18.2)
        .to(q(".shade"), { autoAlpha: 0, duration: 0.6 }, 18.2)
        .to(q(".hero-ground"), { autoAlpha: 1, duration: 0.8 }, 18.2)
        .to(st, { end: 1, duration: 0.8, onUpdate: dirty }, 18.6)
        .to(q(".light"), { yPercent: 0, duration: 1.2, ease: "power3.out" }, 19.4)
        .to(q(".light-in"), { autoAlpha: 1, duration: 0.6, stagger: 0.15 }, 20.2)
        .to({}, { duration: 1 });
      // The top bar turns dark once the facts table, the first all-light part, reaches it.
      const facts = document.querySelector(".facts");
      if (nav && facts) ScrollTrigger.create({
        trigger: facts, start: "top 64px",
        onEnter: () => nav.setAttribute("data-tone", "dark"), onLeaveBack: () => nav.setAttribute("data-tone", "light"),
      });
    }, root);

    return () => { gsap.ticker.remove(tick); window.removeEventListener("resize", resize); ctx.revert(); };
  }, []);

  return (
    <div className="stage" ref={stage}>
      <div className="hero-ground" aria-hidden="true" />
      <canvas ref={filmCv} className="cv film-cv" aria-hidden="true" />
      <div className="shade" aria-hidden="true" />
      <FitWord className="hero-word" text="Rexion" />

      <div className="hero-ui">
        <h1 className="hero-q">Will tomorrow be too hot for your birds?</h1>
        <dl className="spec">
          <div><dt>Checked</dt><dd>9 pm, every evening</dd></div>
          <div><dt>Forecasts</dt><dd>Two for your town</dd></div>
          <div><dt>Heat limit</dt><dd>Yours, 34&nbsp;°C to start</dd></div>
          <div><dt>Towns</dt><dd>27 covered</dd></div>
        </dl>
        <div className="dock">
          <span>Free. No account, no wallet.</span>
          <PillLink href="/setup" mark={<EggChip />}>Set up your house</PillLink>
        </div>
      </div>

      <section className="scene s-evening" aria-label="Every evening">
        <h2 className="scene-word">Every evening</h2>
        <p className="scene-line">At 9&nbsp;pm, Rexion checks tomorrow&rsquo;s weather for your town.</p>
        <dl className="scene-ui forecast">
          <div><dt>Kano, tomorrow</dt><dd /></div>
          <div><dt>Forecast 1</dt><dd>33.1&nbsp;°C</dd></div>
          <div><dt>Forecast 2</dt><dd>34&nbsp;°C</dd></div>
        </dl>
      </section>

      <section className="scene s-hot" aria-label="Too hot">
        <h2 className="scene-word">Too hot</h2>
        <p className="scene-line">Rexion compares tomorrow&rsquo;s forecast with the heat limit you set. If the forecast reaches your limit, you get tonight&rsquo;s jobs.</p>
        <div className="scene-ui"><HeatSplit /></div>
      </section>

      <section className="scene s-ready" aria-label="Ready">
        <h2 className="scene-word">Ready</h2>
        <p className="scene-line">You get three jobs, each with the time it must be done by.</p>
        <ol className="scene-ui jobs-list">
          {JOBS.map((j) => <li className="job-line" key={j.due}><time>{j.due}</time><span>{j.task}</span></li>)}
        </ol>
      </section>

      <section className="light" aria-label="What Rexion does">
        <div className="light-body">
          <p className="light-text light-in">Rexion checks the weather for your poultry house every evening, and tells you what to do before a hot day.</p>
          <div className="light-cta light-in">
            <PillLink href="/setup" mark={<EggChip />}>Set up your house</PillLink>
            </div>
        </div>
      </section>

      <canvas ref={eggCv} className="cv egg-cv" aria-hidden="true" />
    </div>
  );
}
