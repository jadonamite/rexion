"use client";
import { useEffect, useRef, useState } from "react";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/ssr";
import { Modal } from "./Modal";
import { PillButton } from "../kit/PillButton";
import { EggChip } from "../front/EggChip";

// Example lines shown while holding, with the parts to swap in bold.
export type Script = { lead: string; said: string }[];
export const SETUP_SCRIPT: Script = [
  { lead: "My farm is", said: "Ade Poultry in Ibadan" },
  { lead: "It is", said: "open-sided, with curtains" },
  { lead: "Warn me when it gets to", said: "34 degrees" },
  { lead: "My workers need", said: "8 hours" },
  { lead: "Fill the drinkers by", said: "6 in the morning" },
  { lead: "Check the fans by", said: "7" },
];
export const HOW_SCRIPT: Script = [{ lead: "Fill the", said: "two big tanks from the borehole" }, { lead: "then", said: "open every drinker line and check it runs" }];
export const CHANGE_SCRIPT: Script = [{ lead: "Warn me at", said: "35 degrees" }, { lead: "Move the water job to", said: "5 in the morning" }, { lead: "Add a job:", said: "check the generator diesel by 5:30" }];
export const JOB_SCRIPT: Script = [{ lead: "Check the generator has diesel by", said: "5:30 in the morning" }];

function ScriptLines({ script }: { script: Script }) {
  return <ol className="hs-script">{script.map((l) => <li key={l.lead}>{l.lead} <b>{l.said}</b></li>)}</ol>;
}

const MAX_MS = 60_000, MIN_MS = 600;

// Press and hold to record, let go to send. Works with a finger, a mouse, or Space/Enter held down.
// While held, a card shows what to say; a quick tap opens the same example as a popup instead.
export function HoldToSpeak({ label, script, onAudio, onError, disabled = false }: { label: string; script: Script; onAudio: (audio: Blob) => void; onError: (message: string) => void; disabled?: boolean }) {
  const [help, setHelp] = useState(false);
  const [supported, setSupported] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const rec = useRef<{ recorder: MediaRecorder; stream: MediaStream; started: number; timer: number; tick: number; cancelled: boolean } | null>(null);
  const holding = useRef(false);

  useEffect(() => { setSupported(typeof window !== "undefined" && "MediaRecorder" in window && !!navigator.mediaDevices?.getUserMedia); }, []);
  useEffect(() => () => { const r = rec.current; if (r) { r.cancelled = true; r.recorder.state !== "inactive" && r.recorder.stop(); } }, []);

  async function start() {
    if (rec.current || disabled) return;
    holding.current = true;
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { holding.current = false; onError("Rexion needs the microphone. Allow it in your browser, then hold the button again."); return; }
    // Let go before the microphone was ready (a tap, or the permission prompt): show what to say.
    if (!holding.current) { stream.getTracks().forEach((t) => t.stop()); setHelp(true); return; }
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = () => {
      const r = rec.current; rec.current = null;
      stream.getTracks().forEach((t) => t.stop());
      setRecording(false); setSeconds(0);
      if (!r || r.cancelled) return;
      clearTimeout(r.timer); clearInterval(r.tick);
      if (performance.now() - r.started < MIN_MS) { setHelp(true); return; }
      onAudio(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
    };
    recorder.start();
    const started = performance.now();
    rec.current = { recorder, stream, started, cancelled: false,
      timer: window.setTimeout(() => stop(), MAX_MS),
      tick: window.setInterval(() => setSeconds(Math.floor((performance.now() - started) / 1000)), 250) };
    setRecording(true);
  }
  function stop() {
    holding.current = false;
    const r = rec.current; if (!r) return;
    clearTimeout(r.timer); clearInterval(r.tick);
    if (r.recorder.state !== "inactive") r.recorder.stop();
  }

  if (!supported) return null;
  return (
    <>
      <button type="button" className={`hs${recording ? " is-on" : ""}`} disabled={disabled} aria-pressed={recording}
        onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); start(); }}
        onPointerUp={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); start(); } }}
        onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); stop(); } }}>
        <span className="hs-mic" aria-hidden="true"><MicrophoneIcon weight="fill" size={20} /></span>
        <span className="hs-text" aria-live="polite">{recording ? `Listening · 0:${String(seconds).padStart(2, "0")}` : label}</span>
      </button>
      {recording && (
        // Lets touches pass through, so the finger keeps holding the button underneath.
        <div className="hs-over" aria-hidden="true">
          <div className="hs-card">
            <p className="hs-live"><span className="hs-dot" />Listening · 0:{String(seconds).padStart(2, "0")}</p>
            <p className="hs-say">Say it like this, with your own details</p>
            <ScriptLines script={script} />
            <p className="ap-hint st-center">Let go of the button when you finish</p>
          </div>
        </div>
      )}
      <Modal open={help} title="What to say" onClose={() => setHelp(false)} hideTitle>
        <div className="ap-status">
          <h2 className="ap-status-title">Hold the button, then speak</h2>
          <p className="ap-sub">Keep your finger on the button the whole time. Say it like this, with your own details, then let go.</p>
          <ScriptLines script={script} />
          <p className="ap-hint st-center">English or Pidgin works best</p>
          <div className="ap-actions"><PillButton className="ap-wide" onClick={() => setHelp(false)} mark={<EggChip />}>Got it</PillButton></div>
        </div>
      </Modal>
    </>
  );
}

// Sends a recording to Rexion and returns what was heard plus the values read from it.
export async function sendSpeech<T>(audio: Blob, mode: "setup" | "job" | "how" | "change", current?: unknown): Promise<{ heard: string } & T> {
  const form = new FormData();
  if (current) form.append("current", JSON.stringify(current));
  form.append("audio", audio, "speech");
  form.append("mode", mode);
  const res = await fetch("/api/voice", { method: "POST", body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Rexion could not understand that just now. Try again, or fill it in by hand.");
  return data;
}
