// House names as link names, safe to use in the browser.
// "Ade's Poultry, Kano" -> "ades-poultry-kano"
export function slugify(name: string): string {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "");
}
export function validSlug(slug: string): boolean { return /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug); }
