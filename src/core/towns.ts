// Towns a house can be registered in. Only the request label leaves the server.
export type Town = { id: string; name: string; state: string };

export const TOWNS: Town[] = [
  { id: "aba", name: "Aba", state: "Abia" },
  { id: "abakaliki", name: "Abakaliki", state: "Ebonyi" },
  { id: "abeokuta", name: "Abeokuta", state: "Ogun" },
  { id: "abuja", name: "Abuja", state: "FCT" },
  { id: "ado-ekiti", name: "Ado-Ekiti", state: "Ekiti" },
  { id: "akure", name: "Akure", state: "Ondo" },
  { id: "asaba", name: "Asaba", state: "Delta" },
  { id: "awka", name: "Awka", state: "Anambra" },
  { id: "badagry", name: "Badagry", state: "Lagos" },
  { id: "bauchi", name: "Bauchi", state: "Bauchi" },
  { id: "benin-city", name: "Benin City", state: "Edo" },
  { id: "birnin-kebbi", name: "Birnin Kebbi", state: "Kebbi" },
  { id: "calabar", name: "Calabar", state: "Cross River" },
  { id: "damaturu", name: "Damaturu", state: "Yobe" },
  { id: "dutse", name: "Dutse", state: "Jigawa" },
  { id: "ede", name: "Ede", state: "Osun" },
  { id: "enugu", name: "Enugu", state: "Enugu" },
  { id: "epe", name: "Epe", state: "Lagos" },
  { id: "gombe", name: "Gombe", state: "Gombe" },
  { id: "gusau", name: "Gusau", state: "Zamfara" },
  { id: "ibadan", name: "Ibadan", state: "Oyo" },
  { id: "ijebu-ode", name: "Ijebu Ode", state: "Ogun" },
  { id: "ikare", name: "Ikare", state: "Ondo" },
  { id: "ikorodu", name: "Ikorodu", state: "Lagos" },
  { id: "ilaro", name: "Ilaro", state: "Ogun" },
  { id: "ilesa", name: "Ilesa", state: "Osun" },
  { id: "ilorin", name: "Ilorin", state: "Kwara" },
  { id: "iseyin", name: "Iseyin", state: "Oyo" },
  { id: "jalingo", name: "Jalingo", state: "Taraba" },
  { id: "jos", name: "Jos", state: "Plateau" },
  { id: "kaduna", name: "Kaduna", state: "Kaduna" },
  { id: "kafanchan", name: "Kafanchan", state: "Kaduna" },
  { id: "kano", name: "Kano", state: "Kano" },
  { id: "katsina", name: "Katsina", state: "Katsina" },
  { id: "keffi", name: "Keffi", state: "Nasarawa" },
  { id: "lafia", name: "Lafia", state: "Nasarawa" },
  { id: "lagos", name: "Lagos", state: "Lagos" },
  { id: "lokoja", name: "Lokoja", state: "Kogi" },
  { id: "maiduguri", name: "Maiduguri", state: "Borno" },
  { id: "makurdi", name: "Makurdi", state: "Benue" },
  { id: "minna", name: "Minna", state: "Niger" },
  { id: "nsukka", name: "Nsukka", state: "Enugu" },
  { id: "ogbomosho", name: "Ogbomosho", state: "Oyo" },
  { id: "ondo", name: "Ondo", state: "Ondo" },
  { id: "onitsha", name: "Onitsha", state: "Anambra" },
  { id: "osogbo", name: "Osogbo", state: "Osun" },
  { id: "ota", name: "Ota", state: "Ogun" },
  { id: "otukpo", name: "Otukpo", state: "Benue" },
  { id: "owerri", name: "Owerri", state: "Imo" },
  { id: "owo", name: "Owo", state: "Ondo" },
  { id: "oyo", name: "Oyo", state: "Oyo" },
  { id: "port-harcourt", name: "Port Harcourt", state: "Rivers" },
  { id: "sagamu", name: "Sagamu", state: "Ogun" },
  { id: "sokoto", name: "Sokoto", state: "Sokoto" },
  { id: "suleja", name: "Suleja", state: "Niger" },
  { id: "umuahia", name: "Umuahia", state: "Abia" },
  { id: "uyo", name: "Uyo", state: "Akwa Ibom" },
  { id: "warri", name: "Warri", state: "Delta" },
  { id: "yenagoa", name: "Yenagoa", state: "Bayelsa" },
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
