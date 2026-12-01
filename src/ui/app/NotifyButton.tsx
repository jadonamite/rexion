"use client";
import { useEffect, useState } from "react";
import { BellRingingIcon, BellSimpleSlashIcon } from "@phosphor-icons/react/dist/ssr";

type State = "checking" | "unsupported" | "install" | "off" | "on" | "busy" | "denied";

const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } } };
const supported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
// iPhones only allow notifications once the site is on the home screen.
const needsInstall = () => typeof window !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent) && !(window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone);

function keyBytes(b64: string) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
// Waits until the worker is active: subscribing before that fails on a phone's first visit.
async function registration() { await navigator.serviceWorker.register("/sw.js"); return navigator.serviceWorker.ready; }

async function send(path: string, auth: string | undefined, method: "POST" | "DELETE", sub: PushSubscription) {
  const res = await fetch(path, { method, headers: { "content-type": "application/json", ...(auth ? { authorization: `Bearer ${auth}` } : {}) }, body: JSON.stringify(sub.toJSON()) });
  if (!res.ok) throw new Error();
}

// Stops this phone's messages for one house, used on log out. Never throws.
export async function forgetPush(path: string, auth: string | undefined, storeKey: string) {
  store.set(storeKey, null);
  try { if (!supported()) return; const sub = await (await registration()).pushManager.getSubscription(); if (sub) await send(path, auth, "DELETE", sub); } catch { /* best effort */ }
}

// "Tell me on this phone": asks once for permission, then the phone gets the evening message for this house.
export function NotifyButton({ path, auth, storeKey, offLabel, onLabel }: { path: string; auth?: string; storeKey: string; offLabel: string; onLabel: string }) {
  const [state, setState] = useState<State>("checking");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supported()) { setState(needsInstall() ? "install" : "unsupported"); return; }
    if (Notification.permission === "denied") { setState("denied"); return; }
    (async () => {
      try { if (!(await fetch("/api/push/key")).ok) { setState("unsupported"); return; } } catch { setState("unsupported"); return; }
      try { const sub = await (await registration()).pushManager.getSubscription(); setState(sub && store.get(storeKey) === "1" ? "on" : "off"); }
      catch { setState("off"); }
    })();
  }, [storeKey]);

  async function turnOn() {
    setError(null); setState("busy");
    try {
      if ((await Notification.requestPermission()) !== "granted") { setState("denied"); return; }
      const res = await fetch("/api/push/key");
      if (!res.ok) throw new Error();
      const { key } = await res.json();
      const reg = await registration();
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
      await send(path, auth, "POST", sub);
      store.set(storeKey, "1"); setState("on");
    } catch (e) { console.error("Rexion messages:", e); setError("That did not work. Check your connection and try again."); setState("off"); }
  }
  async function turnOff() {
    setError(null); setState("busy");
    try { const sub = await (await registration()).pushManager.getSubscription(); if (sub) await send(path, auth, "DELETE", sub); store.set(storeKey, null); setState("off"); }
    catch { setError("That did not work. Try again."); setState("on"); }
  }

  if (state === "checking" || state === "unsupported") return null;
  if (state === "install") return <p className="nb-hint"><BellRingingIcon weight="fill" size={16} aria-hidden="true" />To get messages on an iPhone, tap Share, then Add to Home Screen, and open Rexion from there.</p>;
  if (state === "denied") return <p className="nb-hint"><BellSimpleSlashIcon weight="fill" size={16} aria-hidden="true" />Messages are blocked for this site. Allow them in your browser settings to turn them on.</p>;
  const on = state === "on";
  return (
    <div className="nb">
      <button type="button" className={`nb-btn${on ? " is-on" : ""}`} aria-pressed={on} disabled={state === "busy"} onClick={on ? turnOff : turnOn}>
        <span className="nb-icon" aria-hidden="true"><BellRingingIcon weight="fill" size={18} /></span>
        <span className="nb-t">{on ? onLabel : offLabel}</span>
        {on && <span className="nb-stop">Stop</span>}
      </button>
      {error && <p className="ap-error" role="alert">{error}</p>}
    </div>
  );
}
