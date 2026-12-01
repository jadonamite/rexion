import { groqKey } from "../../../config";
import { cleanChange, cleanJob, cleanSetup, readChange, readCurrentFarm, readSpoken, snapTown, transcribe } from "../../../core/voice";

export const runtime = "nodejs";
const MAX_BYTES = 4 * 1024 * 1024;

// Takes a short recording and returns what was heard plus the form values read from it. Nothing is stored.
export async function POST(request: Request) {
  let form: FormData;
  try { form = await request.formData(); } catch { return Response.json({ error: "Send the recording again." }, { status: 400 }); }
  const audio = form.get("audio");
  const m = form.get("mode");
  const mode = m === "job" || m === "how" || m === "change" ? m : "setup";
  const current = mode === "change" ? readCurrentFarm(form.get("current")) : null;
  if (mode === "change" && !current) return Response.json({ error: "Open your house again and try once more." }, { status: 400 });
  if (!(audio instanceof Blob) || audio.size === 0) return Response.json({ error: "Nothing was recorded. Hold the button while you speak." }, { status: 400 });
  if (audio.size > MAX_BYTES) return Response.json({ error: "That was too long. Keep it under a minute." }, { status: 413 });
  try {
    const key = groqKey();
    const said = await transcribe(audio, key);
    if (!said) return Response.json({ error: "Nothing was heard. Hold the button and speak a little louder." }, { status: 422 });
    // How a job is done is kept in the farmer's own words.
    const heard = mode === "how" ? said : snapTown(said);
    if (mode === "how") return Response.json({ heard }, { headers: { "Cache-Control": "no-store" } });
    if (mode === "change") return Response.json({ heard, change: cleanChange(await readChange(heard, current!, key), current!.jobs.length) }, { headers: { "Cache-Control": "no-store" } });
    const raw = await readSpoken(heard, mode, key);
    return Response.json({ heard, ...(mode === "job" ? { job: cleanJob(raw) } : { setup: cleanSetup(raw) }) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Rexion could not understand that just now. Try again, or fill it in by hand." }, { status: 503 });
  }
}
