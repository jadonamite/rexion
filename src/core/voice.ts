import { TOWNS } from "./towns";
import type { Housing } from "./defaults";

// Turning a spoken setup into form values. Speech becomes text with Whisper, then a small model reads the
// text into fields. Nothing is saved: the farmer sees the filled form and confirms every step.

export type JobWhen = "heat" | "rain" | "cold";
export type SpokenJob = { kind: "water" | "ventilation" | "misting" | "feeding-plan" | "other"; label: string; time: string | null; when: JobWhen };
export type SpokenSetup = { name: string | null; town: string | null; houseType: Housing | null; thresholdC: number | null; leadHours: number | null; rainOn: boolean | null; coldBelowC: number | null; jobs: SpokenJob[] };

const KINDS = ["water", "ventilation", "misting", "feeding-plan", "other"] as const;
const HOUSING: Housing[] = ["open_sided", "controlled", "other"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const when = (v: unknown): JobWhen => (v === "rain" || v === "cold" ? v : "heat");

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const int = (v: unknown, lo: number, hi: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n) : null;
};
// Spelling distance where swapping one vowel for another counts half, since accents bend vowels first.
function soundDistance(a: string, b: string) {
  const vowel = (c: string) => "aeiou".includes(c);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const sub = a[i - 1] === b[j - 1] ? 0 : vowel(a[i - 1]) && vowel(b[j - 1]) ? 0.5 : 1;
      row.push(Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + sub));
    }
    prev = row;
  }
  return prev[b.length];
}
const SNAP_TOWNS = TOWNS.filter((t) => t.name.length >= 5 && !t.name.includes(" "));
// Speech recognition often bends a town's vowels ("Ilarin" for Ilorin). A word after "in", "at", "near", "around"
// or "from" that is within one letter of exactly one town becomes that town, unless a town is already named.
export function snapTown(text: string): string {
  const lower = text.toLowerCase();
  if (TOWNS.some((t) => new RegExp(`\\b${t.name.toLowerCase()}\\b`).test(lower))) return text;
  return text.replace(/\b(in|at|near|around|from)(\s+)([A-Za-z]{5,})\b/gi, (said, before: string, gap: string, word: string) => {
    const [best, next] = SNAP_TOWNS.map((t) => ({ d: soundDistance(word.toLowerCase(), t.name.toLowerCase()), name: t.name })).sort((x, y) => x.d - y.d);
    return best.d > 0 && best.d <= 1 && next.d > best.d ? `${before}${gap}${best.name}` : said;
  });
}
function town(v: unknown) {
  const s = str(v, 60)?.toLowerCase(); if (!s) return null;
  return TOWNS.find((t) => t.id === s || t.name.toLowerCase() === s)?.id ?? null;
}
function time(v: unknown) {
  const s = str(v, 5); if (!s) return null;
  const padded = /^\d:\d\d$/.test(s) ? `0${s}` : s;
  return TIME.test(padded) ? padded : null;
}

// Keeps only values the form accepts; anything unclear is left empty for the farmer to choose.
export function cleanSetup(raw: unknown): SpokenSetup {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const jobs = Array.isArray(o.jobs) ? o.jobs : [];
  return {
    name: str(o.name, 40)?.replace(/\b\p{Ll}/gu, (c) => c.toUpperCase()) ?? null,
    town: town(o.town),
    houseType: HOUSING.includes(o.houseType as Housing) ? (o.houseType as Housing) : null,
    thresholdC: int(o.thresholdC, 25, 45),
    leadHours: int(o.leadHours, 3, 12),
    rainOn: o.rainOn === true ? true : null,
    coldBelowC: int(o.coldBelowC, 5, 30),
    jobs: jobs.slice(0, 8).flatMap((j): SpokenJob[] => {
      const r = (j && typeof j === "object" ? j : {}) as Record<string, unknown>;
      const said = str(r.label, 200); if (!said) return [];
      const label = said[0].toUpperCase() + said.slice(1);
      const kind = KINDS.includes(r.kind as SpokenJob["kind"]) ? (r.kind as SpokenJob["kind"]) : "other";
      return [{ kind, label, time: time(r.time), when: when(r.when) }];
    }),
  };
}

const SYSTEM = `You read what a Nigerian poultry farmer said while setting up Rexion, a heat warning service, and return JSON only.
Fields (use null when the farmer did not say it; never guess):
- name: the farm or house name, as said.
- town: one of these ids: ${TOWNS.map((t) => t.id).join(", ")}. Pick the id for the town said, or null if it is not in the list.
- houseType: "open_sided" (curtains, mesh, open sides), "controlled" (closed, fans, cooling) or "other".
- thresholdC: the temperature in Celsius at which they want a warning.
- leadHours: how many hours of notice their workers need.
- rainOn: true if they want a warning when rain is coming, else null.
- coldBelowC: the night temperature in Celsius below which they want a cold-night warning, or null.
- jobs: jobs to get ready, each {"kind": "water"|"ventilation"|"misting"|"feeding-plan"|"other", "label": short plain wording, "time": "HH:MM" 24-hour or null, "when": "heat"|"rain"|"cold"}.
  "when" is what the job is for: "rain" for jobs before rain ("when it rains, cover the feed"), "cold" for jobs before a cold night ("on a cold night, close the curtains"), otherwise "heat".
The farmer may mix English, Pidgin, Yoruba, Hausa or Igbo. The text comes from speech recognition, so town names may be misspelled: choose the town that clearly sounds the same (for example "Iberton" is ibadan).
These jobs happen the morning before the heat, so a time without am or pm from 1 to 11 is morning ("half past five" is "05:30"; "6 in the morning" is "06:00").`;

const JOB_SYSTEM = `You read one job a Nigerian poultry farmer said aloud and return JSON only: {"label": short plain wording of the job, "time": "HH:MM" 24-hour or null, "when": "rain" if it is a job before rain ("when it rains, cover the feed"), "cold" if it is before a cold night, otherwise "heat"}. Never guess a time that was not said. Jobs happen the morning before the heat, so a time without am or pm from 1 to 11 is morning ("half past five" is "05:30"). The farmer may mix English, Pidgin, Yoruba, Hausa or Igbo.`;

const GROQ = "https://api.groq.com/openai/v1";

export async function transcribe(audio: Blob, key: string, fetcher: typeof fetch = fetch): Promise<string> {
  const form = new FormData();
  const ext = /mp4|m4a|aac/.test(audio.type) ? "m4a" : /ogg/.test(audio.type) ? "ogg" : /wav/.test(audio.type) ? "wav" : /mpeg|mp3/.test(audio.type) ? "mp3" : "webm";
  form.append("file", audio, `speech.${ext}`);
  form.append("model", "whisper-large-v3-turbo");
  form.append("temperature", "0");
  form.append("prompt", `Poultry farm setup in Nigeria. Towns: ${TOWNS.map((t) => t.name).join(", ")}. Degrees Celsius, hours, drinkers, fans, curtains.`);
  const res = await fetcher(`${GROQ}/audio/transcriptions`, { method: "POST", headers: { authorization: `Bearer ${key}` }, body: form });
  if (!res.ok) throw new Error(`transcription ${res.status}`);
  return String((await res.json()).text ?? "").trim();
}

export async function readSpoken(text: string, mode: "setup" | "job", key: string, fetcher: typeof fetch = fetch): Promise<unknown> {
  const res = await fetcher(`${GROQ}/chat/completions`, {
    method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: "openai/gpt-oss-20b", temperature: 0, response_format: { type: "json_object" },
      messages: [{ role: "system", content: mode === "setup" ? SYSTEM : JOB_SYSTEM }, { role: "user", content: text }],
    }),
  });
  if (!res.ok) throw new Error(`reading ${res.status}`);
  const content = (await res.json()).choices?.[0]?.message?.content;
  return JSON.parse(typeof content === "string" ? content : "{}");
}

export function cleanJob(raw: unknown): { label: string | null; time: string | null; when: JobWhen } {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const label = str(o.label, 200);
  return { label: label ? label[0].toUpperCase() + label.slice(1) : null, time: time(o.time), when: when(o.when) };
}

// A spoken change to an existing farm: new values for a few settings, and edits to jobs by their number.
export type CurrentFarm = { town: string; houseType: Housing; thresholdC: number; leadHours: number; jobs: { label: string; time: string; how?: string }[] };
export type JobEdit = { index: number | null; remove: boolean; label: string | null; time: string | null; how: string | null };
export type SpokenChange = { town: string | null; houseType: Housing | null; thresholdC: number | null; leadHours: number | null; jobs: JobEdit[] };

const CHANGE_SYSTEM = `A Nigerian poultry farmer is changing their Rexion heat-warning settings by voice. You get their current settings as JSON and what they said. Return JSON only:
{"town": id or null, "houseType": "open_sided"|"controlled"|"other"|null, "thresholdC": number or null, "leadHours": number or null,
 "jobs": [{"index": number of an existing job or null for a new job, "remove": true|false, "label": new wording or null, "time": "HH:MM" or null, "how": how the job is done in their words or null}]}
Only include what they asked to change; null means keep. Town ids: ${TOWNS.map((t) => t.id).join(", ")}.
Match a job by meaning ("the water one" is the drinking water job). Jobs happen the morning before the heat, so a time without am or pm from 1 to 11 is morning.
Speech recognition may misspell words. The farmer may mix English, Pidgin, Yoruba, Hausa or Igbo.`;

export async function readChange(text: string, current: CurrentFarm, key: string, fetcher: typeof fetch = fetch): Promise<unknown> {
  const res = await fetcher(`${GROQ}/chat/completions`, {
    method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: "openai/gpt-oss-20b", temperature: 0, response_format: { type: "json_object" },
      messages: [{ role: "system", content: CHANGE_SYSTEM }, { role: "user", content: `Current settings: ${JSON.stringify({ ...current, jobs: current.jobs.map((j, index) => ({ index, ...j })) })}\nThey said: ${text}` }],
    }),
  });
  if (!res.ok) throw new Error(`reading ${res.status}`);
  const content = (await res.json()).choices?.[0]?.message?.content;
  return JSON.parse(typeof content === "string" ? content : "{}");
}

// Keeps only edits the form accepts and that point at a real job.
export function cleanChange(raw: unknown, jobCount: number): SpokenChange {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const jobs = Array.isArray(o.jobs) ? o.jobs : [];
  return {
    town: town(o.town),
    houseType: HOUSING.includes(o.houseType as Housing) ? (o.houseType as Housing) : null,
    thresholdC: int(o.thresholdC, 25, 45),
    leadHours: int(o.leadHours, 3, 12),
    jobs: jobs.slice(0, 8).flatMap((j): JobEdit[] => {
      const r = (j && typeof j === "object" ? j : {}) as Record<string, unknown>;
      const index = typeof r.index === "number" && Number.isInteger(r.index) && r.index >= 0 && r.index < jobCount ? r.index : null;
      // Removing a job that matches none of the farm's jobs changes nothing.
      if (r.remove === true && index === null) return [];
      const said = str(r.label, 200);
      const edit = { index, remove: r.remove === true && index !== null, label: said ? said[0].toUpperCase() + said.slice(1) : null, time: time(r.time), how: str(r.how, 500) };
      if (index === null && (!edit.label || edit.remove)) return [];
      if (index !== null && !edit.remove && !edit.label && !edit.time && !edit.how) return [];
      return [edit];
    }),
  };
}

export function readCurrentFarm(raw: unknown): CurrentFarm | null {
  try {
    const o = JSON.parse(typeof raw === "string" ? raw : "") as Record<string, unknown>;
    if (!o || !Array.isArray(o.jobs)) return null;
    return {
      town: String(o.town ?? ""), houseType: (HOUSING.includes(o.houseType as Housing) ? o.houseType : "other") as Housing,
      thresholdC: Number(o.thresholdC), leadHours: Number(o.leadHours),
      jobs: o.jobs.slice(0, 20).map((j) => { const r = (j ?? {}) as Record<string, unknown>; return { label: String(r.label ?? "").slice(0, 200), time: String(r.time ?? "").slice(0, 5), ...(r.how ? { how: String(r.how).slice(0, 500) } : {}) }; }),
    };
  } catch { return null; }
}
