// Geometry of the approved mark (1000 box, y down) and its build over time.
const T = 100, B = 900, L = 110, R = 890, W = 330, NS = 205, NB = 200, NT = 330;
export const EGG = { cx: 500, cy: 492, rx: 96, ry: 126 }, GAP = 32;
const N = 240;

type Pt = [number, number];

function resample(src: Pt[]): Pt[] {
  let k = 0;
  src.forEach((p, i) => { if (p[0] - p[1] < src[k][0] - src[k][1]) k = i; });
  const ring = [...src.slice(k), ...src.slice(0, k), src[k]];
  const len = [0];
  for (let i = 1; i < ring.length; i++) len.push(len[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
  const out: Pt[] = [];
  let j = 0;
  for (let i = 0; i < N; i++) {
    const d = (len[len.length - 1] * i) / N;
    while (len[j + 1] < d) j++;
    const t = (d - len[j]) / (len[j + 1] - len[j] || 1);
    out.push([ring[j][0] + (ring[j + 1][0] - ring[j][0]) * t, ring[j][1] + (ring[j + 1][1] - ring[j][1]) * t]);
  }
  return out;
}

const spike = (h: number): Pt[] => [[440, B], [500, B - h], [560, B]];
const SLAB: Pt[] = [[L, T], [R, T], [R, B], [L, B]];
const xshape = (nt: number): Pt[] => [[L, T], [L + W, T], [500, T + nt], [R - W, T], [R, T], [R - NS, 500], [R, B], [R - W, B], [500, B - NB], [L + W, B], [L, B], [L + NS, 500]];

const H = B - T;
const R_HI = resample(spike(H * 1.2)), R_SP = resample(spike(H)), R_SLAB = resample(SLAB), R_X0 = resample(xshape(200));

export const clamp = (t: number) => Math.min(1, Math.max(0, t));
export const ease = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
const back = (t: number, s = 1.5) => { t = clamp(t) - 1; return t * t * ((s + 1) * t + s) + 1; };
const mix = (a: Pt[], b: Pt[], t: number): Pt[] => a.map((p, i) => [p[0] + (b[i][0] - p[0]) * t, p[1] + (b[i][1] - p[1]) * t]);
export const d = (pts: Pt[]) => "M" + pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("L") + "Z";

export function eggPath(sx: number, sy: number, grow = 0) {
  const pts: Pt[] = [];
  for (let i = 0; i < 96; i++) {
    const a = (2 * Math.PI * i) / 96, y = Math.sin(a);
    pts.push([EGG.cx + (EGG.rx * sx + grow) * Math.cos(a) * (1 + 0.16 * y), EGG.cy + (EGG.ry * sy + grow) * y]);
  }
  return d(pts);
}

export function markAt(t: number) {
  if (t < 0.25) return { x: "", ring: "", egg: "" };
  let outer: Pt[];
  if (t < 0.6) outer = resample(spike(Math.max(4, H * 1.2 * back((t - 0.25) / 0.35, 1.2))));
  else if (t < 0.8) outer = mix(R_HI, R_SP, ease((t - 0.6) / 0.2));
  else if (t < 1.05) outer = mix(R_SP, R_SLAB, back((t - 0.8) / 0.25, 1.1));
  else if (t < 1.5) outer = mix(R_SLAB, R_X0, back((t - 1.05) / 0.45, 1.1));
  else outer = resample(xshape(t > 1.75 ? 200 + (NT - 200) * back((t - 1.75) / 0.35, 1.3) : 200));
  const g = t >= 1.5 ? back((t - 1.5) / 0.35, 1.4) : 0;
  const s = t >= 2.1 ? back((t - 2.1) / 0.35, 2.2) : 0;
  return {
    x: d(outer),
    ring: g > 0 ? eggPath(g, g, GAP * Math.min(1, g)) : "",
    egg: s > 0 ? eggPath(s, s) : "",
  };
}

