// The key a phone keeps for each house it has opened, so the PIN is asked only once per phone.
export type SavedHouse = { id: string; token: string; name: string };
const key = (slug: string) => `rexion-house:${slug}`;
export function readSaved(slug: string): SavedHouse | null {
  try { const v = JSON.parse(localStorage.getItem(key(slug)) ?? "null"); return v && typeof v.id === "string" && /^[a-f0-9]{48}$/.test(v.token) ? v : null; } catch { return null; }
}
export function save(slug: string, house: SavedHouse) { try { localStorage.setItem(key(slug), JSON.stringify(house)); } catch {} }
export function forget(slug: string) { try { localStorage.removeItem(key(slug)); } catch {} }
