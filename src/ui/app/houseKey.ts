// What a phone remembers about the houses it has opened.
// Open: the key, so the PIN is asked only once. Locked: just which house, so its PIN screen is one tap away.
export type SavedHouse = { id: string; token: string; name: string; at?: number };
const PREFIX = "rexion-house:", LOCKED = "rexion-locked:";
const key = (slug: string) => `${PREFIX}${slug}`;
const valid = (v: unknown): v is SavedHouse => !!v && typeof (v as SavedHouse).id === "string" && /^[a-f0-9]{48}$/.test(String((v as SavedHouse).token));
export function readSaved(slug: string): SavedHouse | null {
  try { const v = JSON.parse(localStorage.getItem(key(slug)) ?? "null"); return valid(v) ? v : null; } catch { return null; }
}
export function save(slug: string, house: SavedHouse) {
  try { localStorage.setItem(key(slug), JSON.stringify({ ...house, at: Date.now() })); localStorage.removeItem(`${LOCKED}${slug}`); } catch {}
}
// Lock: drop the key but remember the house, so the PIN is needed to get back in.
export function lock(slug: string, name: string) {
  try { localStorage.removeItem(key(slug)); localStorage.setItem(`${LOCKED}${slug}`, JSON.stringify({ name, at: Date.now() })); } catch {}
}
// Log out (or a house that no longer exists): forget it completely.
export function forget(slug: string) { try { localStorage.removeItem(key(slug)); localStorage.removeItem(`${LOCKED}${slug}`); } catch {} }

// The house this phone used most recently, open or locked.
export function lastHouse(): { slug: string; name: string; locked: boolean } | null {
  try {
    let best: { slug: string; name: string; locked: boolean; at: number } | null = null;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i); if (!k) continue;
      const open = k.startsWith(PREFIX), locked = k.startsWith(LOCKED);
      if (!open && !locked) continue;
      const v = JSON.parse(localStorage.getItem(k) ?? "null");
      if (!v || (open && !valid(v)) || typeof v.name !== "string") continue;
      const at = Number(v.at ?? 0);
      if (!best || at > best.at) best = { slug: k.slice(open ? PREFIX.length : LOCKED.length), name: v.name, locked, at };
    }
    return best && { slug: best.slug, name: best.name, locked: best.locked };
  } catch { return null; }
}
