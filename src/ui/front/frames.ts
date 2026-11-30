// Film frames shared by every part of the landing page, loaded once.
// Night aisle (a), heat (b, same camera, starts on a's last frame), and the rendered egg.
export const NIGHT = Array.from({ length: 95 }, (_, i) => `/film/d/a${pad(i + 1)}.webp`);
export const HEAT = Array.from({ length: 95 }, (_, i) => `/film/d/b${pad(i + 1)}.webp`);
export const HERO_EGG = "/film/egg/hero.webp";

type Slot = (HTMLImageElement | null)[];
export const store = { night: Array(NIGHT.length).fill(null) as Slot, heat: Array(HEAT.length).fill(null) as Slot, egg: null as HTMLImageElement | null };
const listeners = new Set<() => void>();
let started = false;

function pad(n: number) { return String(n).padStart(3, "0"); }

// Every 4th frame first so scrubbing works early, then the rest.
function loadOrder(n: number) {
  const order: number[] = [];
  for (let i = 0; i < n; i += 4) order.push(i);
  for (let i = 0; i < n; i++) if (i % 4) order.push(i);
  return order;
}

export const nearest = (list: Slot, i: number) => {
  for (let d = 0; d < list.length; d++) { if (list[i - d]) return list[i - d]; if (list[i + d]) return list[i + d]; }
  return null;
};

export function onFrame(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

// Resolves once the egg and a coarse pass of the night film are in, which is all the hero needs.
export function loadFrames(): Promise<void> {
  return new Promise((resolve) => {
    let coarse = 0, eggIn = false;
    const need = Math.ceil(NIGHT.length / 4);
    const check = () => { if (eggIn && coarse >= need) resolve(); };
    if (started) { const t = setInterval(() => { if (store.egg && store.night.filter(Boolean).length >= need) { clearInterval(t); resolve(); } }, 100); return; }
    started = true;
    const queue: [string, Slot | null, number][] = [
      [HERO_EGG, null, 0],
      ...loadOrder(NIGHT.length).map((i): [string, Slot, number] => [NIGHT[i], store.night, i]),
      ...loadOrder(HEAT.length).map((i): [string, Slot, number] => [HEAT[i], store.heat, i]),
    ];
    let next = 0;
    const worker = async () => {
      while (next < queue.length) {
        const [src, list, i] = queue[next++];
        const img = new Image(); img.src = src;
        try { await img.decode(); } catch { continue; }
        if (list) list[i] = img; else { store.egg = img; eggIn = true; check(); }
        listeners.forEach((fn) => fn());
        if (list === store.night && i % 4 === 0) { coarse++; check(); }
      }
    };
    for (let k = 0; k < 6; k++) worker();
  });
}
