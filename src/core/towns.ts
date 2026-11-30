// Towns a house can be registered in. Only the request label leaves the server.
export type Town = { id: string; name: string; state: string };

export const TOWNS: Town[] = [
  { id: "abeokuta", name: "Abeokuta", state: "Ogun" },
  { id: "abuja", name: "Abuja", state: "FCT" },
  { id: "akure", name: "Akure", state: "Ondo" },
  { id: "bauchi", name: "Bauchi", state: "Bauchi" },
  { id: "benin-city", name: "Benin City", state: "Edo" },
  { id: "enugu", name: "Enugu", state: "Enugu" },
  { id: "gombe", name: "Gombe", state: "Gombe" },
  { id: "ibadan", name: "Ibadan", state: "Oyo" },
  { id: "ilorin", name: "Ilorin", state: "Kwara" },
  { id: "jos", name: "Jos", state: "Plateau" },
  { id: "kaduna", name: "Kaduna", state: "Kaduna" },
  { id: "kano", name: "Kano", state: "Kano" },
  { id: "katsina", name: "Katsina", state: "Katsina" },
  { id: "lafia", name: "Lafia", state: "Nasarawa" },
  { id: "lagos", name: "Lagos", state: "Lagos" },
  { id: "lokoja", name: "Lokoja", state: "Kogi" },
  { id: "maiduguri", name: "Maiduguri", state: "Borno" },
  { id: "makurdi", name: "Makurdi", state: "Benue" },
  { id: "minna", name: "Minna", state: "Niger" },
  { id: "ogbomosho", name: "Ogbomosho", state: "Oyo" },
  { id: "onitsha", name: "Onitsha", state: "Anambra" },
  { id: "osogbo", name: "Osogbo", state: "Osun" },
  { id: "owerri", name: "Owerri", state: "Imo" },
  { id: "port-harcourt", name: "Port Harcourt", state: "Rivers" },
  { id: "sokoto", name: "Sokoto", state: "Sokoto" },
  { id: "yola", name: "Yola", state: "Adamawa" },
  { id: "zaria", name: "Zaria", state: "Kaduna" },
];

export function townById(id: string): Town | undefined {
  return TOWNS.find((t) => t.id === id);
}

// The exact string sent to Telegraph.
export function requestLabel(t: Town): string {
  return `${t.name}, Nigeria`;
}

const norm = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();

// True when a miner's echoed location names the requested town.
export function locationMatches(t: Town, echoed: unknown): boolean {
  if (typeof echoed !== "string" || !echoed.trim()) return false;
  const tokens = norm(echoed).split(" ");
  const state = norm(t.state);
  const suffixes = ["", state, "nigeria", `${state} nigeria`, `${state} state`, `${state} state nigeria`];
  return suffixes.some(suffix => tokens.join(" ") === `${norm(t.name)} ${suffix}`.trim());
}
