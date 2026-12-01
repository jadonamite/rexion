import { groqKey } from "../../../config";
import { cleanJob, cleanSetup, readSpoken, transcribe } from "../../../core/voice";

export const runtime = "nodejs";
const MAX_BYTES = 4 * 1024 * 1024;

// Takes a short recording and returns what was heard plus the form values read from it. Nothing is stored.
export async function POST(request: Request) {
  let form: FormData;
  try { form = await request.formData(); } catch { return Response.json({ error: "Send the recording again." }, { status: 400 }); }
  const audio = form.get("audio");
  const mode = form.get("mode") === "job" ? "job" : "setup";
  if (!(audio instanceof Blob) || audio.size === 0) return Response.json({ error: "Nothing was recorded. Hold the button while you speak." }, { status: 400 });
  if (audio.size > MAX_BYTES) return Response.json({ error: "That was too long. Keep it under a minute." }, { status: 413 });
  try {
    const key = groqKey();
    const heard = await transcribe(audio, key);
    if (!heard) return Response.json({ error: "Nothing was heard. Hold the button and speak a little louder." }, { status: 422 });
    const raw = await readSpoken(heard, mode, key);
    return Response.json({ heard, ...(mode === "job" ? { job: cleanJob(raw) } : { setup: cleanSetup(raw) }) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Rexion could not understand that just now. Try again, or fill it in by hand." }, { status: 503 });
  }
}
