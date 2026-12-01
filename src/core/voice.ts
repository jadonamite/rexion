import { TOWNS } from "./towns";
import type { Housing } from "./defaults";

// Turning a spoken setup into form values. Speech becomes text with Whisper, then a small model reads the
// text into fields. Nothing is saved: the farmer sees the filled form and confirms every step.

export type SpokenJob = { kind: "water" | "ventilation" | "misting" | "feeding-plan" | "other"; label: string; time: string | null };
export type SpokenSetup = { name: string | null; town: string | null; houseType: Housing | null; thresholdC: number | null; leadHours: number | null; jobs: SpokenJob[] };

const KINDS = ["water", "ventilation", "misting", "feeding-plan", "other"] as const;
const HOUSING: Housing[] = ["open_sided", "controlled", "other"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const int = (v: unknown, lo: number, hi: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n) : null;
};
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
    jobs: jobs.slice(0, 8).flatMap((j): SpokenJob[] => {
      const r = (j && typeof j === "object" ? j : {}) as Record<string, unknown>;
      const said = str(r.label, 200); if (!said) return [];
      const label = said[0].toUpperCase() + said.slice(1);
      const kind = KINDS.includes(r.kind as SpokenJob["kind"]) ? (r.kind as SpokenJob["kind"]) : "other";
      return [{ kind, label, time: time(r.time) }];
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
- jobs: jobs to do before a hot day, each {"kind": "water"|"ventilation"|"misting"|"feeding-plan"|"other", "label": short plain wording, "time": "HH:MM" 24-hour or null}.
The farmer may mix English, Pidgin, Yoruba, Hausa or Igbo. The text comes from speech recognition, so town names may be misspelled: choose the town that clearly sounds the same (for example "Iberton" is ibadan).
These jobs happen the morning before the heat, so a time without am or pm from 1 to 11 is morning ("half past five" is "05:30"; "6 in the morning" is "06:00").`;

const JOB_SYSTEM = `You read one job a Nigerian poultry farmer said aloud and return JSON only: {"label": short plain wording of the job, "time": "HH:MM" 24-hour or null}. Never guess a time that was not said. Jobs happen the morning before the heat, so a time without am or pm from 1 to 11 is morning ("half past five" is "05:30"). The farmer may mix English, Pidgin, Yoruba, Hausa or Igbo.`;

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

export function cleanJob(raw: unknown): { label: string | null; time: string | null } {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const label = str(o.label, 200);
  return { label: label ? label[0].toUpperCase() + label.slice(1) : null, time: time(o.time) };
}
