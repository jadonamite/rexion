// The key a phone keeps for each house it has opened, so the PIN is asked only once per phone.
export type SavedHouse = { id: string; token: string; name: string; at?: number };
const PREFIX = "rexion-house:";
const key = (slug: string) => `${PREFIX}${slug}`;
const valid = (v: unknown): v is SavedHouse => !!v && typeof (v as SavedHouse).id === "string" && /^[a-f0-9]{48}$/.test(String((v as SavedHouse).token));
export function readSaved(slug: string): SavedHouse | null {
  try { const v = JSON.parse(localStorage.getItem(key(slug)) ?? "null"); return valid(v) ? v : null; } catch { return null; }
}
export function save(slug: string, house: SavedHouse) { try { localStorage.setItem(key(slug), JSON.stringify({ ...house, at: Date.now() })); } catch {} }
export function forget(slug: string) { try { localStorage.removeItem(key(slug)); } catch {} }
// The house this phone opened most recently, if any.
export function lastSaved(): { slug: string; house: SavedHouse } | null {
  try {
    let best: { slug: string; house: SavedHouse } | null = null;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i); if (!k?.startsWith(PREFIX)) continue;
      const v = JSON.parse(localStorage.getItem(k) ?? "null");
      if (valid(v) && (!best || (v.at ?? 0) > (best.house.at ?? 0))) best = { slug: k.slice(PREFIX.length), house: v };
    }
    return best;
  } catch { return null; }
}
