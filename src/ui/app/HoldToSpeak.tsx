"use client";
import { useEffect, useRef, useState } from "react";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/ssr";

const MAX_MS = 60_000, MIN_MS = 600;

// Press and hold to record, let go to send. Works with a finger, a mouse, or Space/Enter held down.
export function HoldToSpeak({ label, onAudio, onError, disabled = false }: { label: string; onAudio: (audio: Blob) => void; onError: (message: string) => void; disabled?: boolean }) {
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
    // Let go before the microphone was ready: nothing to send.
    if (!holding.current) { stream.getTracks().forEach((t) => t.stop()); return; }
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = () => {
      const r = rec.current; rec.current = null;
      stream.getTracks().forEach((t) => t.stop());
      setRecording(false); setSeconds(0);
      if (!r || r.cancelled) return;
      clearTimeout(r.timer); clearInterval(r.tick);
      if (performance.now() - r.started < MIN_MS) { onError("Hold the button down the whole time you speak, then let go."); return; }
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
    <button type="button" className={`hs${recording ? " is-on" : ""}`} disabled={disabled} aria-pressed={recording}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); start(); }}
      onPointerUp={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); start(); } }}
      onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); stop(); } }}>
      <span className="hs-mic" aria-hidden="true"><MicrophoneIcon weight="fill" size={20} /></span>
      <span className="hs-text" aria-live="polite">{recording ? `Listening · 0:${String(seconds).padStart(2, "0")}` : label}</span>
    </button>
  );
}

// Sends a recording to Rexion and returns what was heard plus the values read from it.
export async function sendSpeech<T>(audio: Blob, mode: "setup" | "job"): Promise<{ heard: string } & T> {
  const form = new FormData();
  form.append("audio", audio, "speech");
  form.append("mode", mode);
  const res = await fetch("/api/voice", { method: "POST", body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Rexion could not understand that just now. Try again, or fill it in by hand.");
  return data;
}
