"use client";

// Reads text aloud with the phone's own voice, preferring a Nigerian English voice when the phone has one.
export function canSpeak() { return typeof window !== "undefined" && "speechSynthesis" in window; }

function pickVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang === "en-NG") ?? voices.find((v) => v.lang === "en-GB") ?? voices.find((v) => v.lang.startsWith("en"));
}

export function speak(text: string, onEnd?: () => void) {
  if (!canSpeak()) return;
  const s = window.speechSynthesis;
  s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice();
  if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-NG";
  u.rate = 0.92;
  if (onEnd) { u.onend = onEnd; u.onerror = onEnd; }
  s.speak(u);
}

export function stopSpeaking() { if (canSpeak()) window.speechSynthesis.cancel(); }
