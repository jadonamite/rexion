"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { PillButton, PillLink } from "../kit/PillButton";
import { EggChip } from "../front/EggChip";
import { townById } from "../../core/towns";
import { SetupStepper, type HouseInput } from "./SetupStepper";
import { CheckIcon, CopyIcon, GearSixIcon, LockSimpleIcon, ThermometerIcon } from "@phosphor-icons/react/dist/ssr";
import { AppLoader } from "./AppLoader";
import { Glyph, jobIcon } from "./Glyph";
import { StatusModal, type Status } from "./StatusModal";

type Run = { id: string; forecast_date: string; result: string | null; show_tasks: boolean | null; status: string; card_token: string | null };
type SavedTask = { label: string; deadlineLocal: string; metadata?: { templateId?: string | null } };
type Settings = Omit<HouseInput, "tasks"> & { tasks: SavedTask[]; name?: string | null; slug?: string | null };

// Greets by the phone's own clock.
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

// The focal line for a check, and the quiet sentence that explains it.
function says(run: Run, limit: number): { title: string; line: string; hot: boolean } {
  switch (run.result) {
    case "heat_job": return { title: "Hot day tomorrow", line: `The forecast reaches your ${limit} °C limit, so tonight's jobs are ready.`, hot: true };
    case "quiet": return { title: "Not too hot tomorrow", line: `Both forecasts stay under ${limit} °C. Nothing to do tonight.`, hot: false };
    case "check_disagree": return run.show_tasks
      ? { title: "Get ready anyway", line: "The two forecasts disagree and one reaches your limit. Do the jobs and check the weather.", hot: true }
      : { title: "Check the weather", line: "The two forecasts disagree too much to trust either.", hot: false };
    case "check_cap": return { title: "Check the weather", line: "The spending limit was reached before both forecasts came in.", hot: false };
    case "check_no_forecast": return { title: "Check the weather", line: "No usable forecast came back tonight.", hot: false };
    default: return { title: "Checking", line: "The check is still running.", hot: false };
  }
}

// The farmer's private page. Opened by name with a PIN (the phone keeps a key), or by an older secret link
// whose key lives after #, so it never reaches server logs.
export function HouseClient({ id, token, slug, onLocked }: { id: string; token?: string; slug?: string; onLocked?: () => void }) {
  const [key, setKey] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "denied" | "error">("loading");
  const [status, setStatus] = useState<Status | null>(null);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);

  const lockedRef = useRef(onLocked);
  lockedRef.current = onLocked;
  const load = useCallback(async (k: string): Promise<Run[] | null> => {
    try {
      const h = { authorization: `Bearer ${k}` };
      const [s, r] = await Promise.all([fetch(`/api/houses/${id}`, { headers: h }), fetch(`/api/houses/${id}/runs`, { headers: h })]);
      if (s.status === 401) { if (lockedRef.current) lockedRef.current(); else setState("denied"); return null; }
      if (!s.ok || !r.ok) { setState("error"); return null; }
      const list: Run[] = (await r.json()).runs ?? [];
      setSettings(await s.json()); setRuns(list); setState("ready"); return list;
    } catch { setState("error"); return null; }
  }, [id]);

  useEffect(() => {
    const k = token ?? window.location.hash.slice(1);
    if (!/^[a-f0-9]{48}$/.test(k)) { setState("denied"); return; }
    setKey(k); load(k);
  }, [load, token]);

  async function checkNow() {
    if (!key || !settings) return;
    setStatus({ kind: "loading", title: "Checking tomorrow\u2019s weather", line: "Buying two forecasts. This can take up to a minute." });
    const failed = (line: string) => setStatus({ kind: "error", title: "The check could not run", line, actions: (<>
      <PillButton className="ap-wide" onClick={checkNow} mark={<EggChip />}>Try again</PillButton>
      <button type="button" className="ap-link" onClick={() => setStatus(null)}>Close</button>
    </>) });
    try {
      const res = await fetch(`/api/houses/${id}/run`, { method: "POST", headers: { authorization: `Bearer ${key}` } });
      if (!res.ok) return failed("Try again in a minute.");
      const list = await load(key);
      const run = list?.[0];
      if (!run) return failed("Try again in a minute.");
      const r = says(run, settings.thresholdC);
      setStatus({ kind: "success", title: r.title, line: r.line, actions: run.card_token ? (<>
        <PillLink href={`/c/${run.card_token}`} className="ap-wide" mark={<EggChip />}>Open tonight&rsquo;s jobs</PillLink>
        <button type="button" className="ap-link" onClick={() => setStatus(null)}>Close</button>
      </>) : undefined });
    } catch { failed("Check your connection and try again."); }
  }

  async function save(body: Record<string, unknown>) {
    if (!key) return "Open this page from your house link.";
    try {
      const res = await fetch(`/api/houses/${id}`, { method: "PATCH", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return typeof data.error === "string" ? data.error : "Your changes could not be saved.";
      setEditing(false); await load(key);
      setStatus({ kind: "success", title: "Changes saved", line: "The next check uses your new settings." });
      return null;
    } catch { return "Your changes could not be saved. Check your connection."; }
  }

  if (state === "loading") return <AppLoader label="Opening your house" />;
  if (state === "denied") return (
    <div className="ap-head"><h1 className="ap-title">This link does not open a house</h1><p className="ap-sub">Open the full link you saved when you set up your house. It ends with a long code after #.</p></div>
  );
  if (state === "error" || !settings) return <div className="ap-head"><h1 className="ap-title">Your house could not load</h1><p className="ap-sub">Refresh the page in a minute.</p></div>;

  const town = townById(settings.town)?.name ?? settings.town;
  const latest = runs[0];
  const now = latest ? says(latest, settings.thresholdC) : null;
  const initial: HouseInput = {
    town: settings.town, houseType: settings.houseType, thresholdC: settings.thresholdC, leadHours: settings.leadHours,
    capRunUsdc: settings.capRunUsdc, capDayUsdc: settings.capDayUsdc,
    tasks: settings.tasks.map((t) => ({ label: t.label, deadlineLocal: t.deadlineLocal, templateId: t.metadata?.templateId ?? undefined })),
  };

  const popup = <StatusModal status={status} onClose={() => setStatus(null)} />;
  if (editing) return (
    <>
      <SetupStepper initial={initial} submitLabel="Save changes" busyTitle="Saving your changes" failTitle="Your changes could not be saved" onSubmit={save} />
      <div className="ap-actions"><button type="button" className="ap-link" onClick={() => setEditing(false)}>Cancel</button></div>
      {popup}
    </>
  );

  return (
    <>
      <div className="ap-head">
        <h1 className="ap-title">{greeting()}, {settings.name ?? town}</h1>
        <p className="ap-sub">{town}</p>
      </div>
      <div className="ap-toolset">
        <button type="button" className="ap-icon" aria-label={copied ? "House link copied" : "Copy my house link"} title="Copy my house link"
          onClick={async () => { try { await navigator.clipboard.writeText(slug ? `${window.location.origin}/h/${slug}` : window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); } }}>
          {copied ? <CheckIcon weight="bold" size={18} /> : <CopyIcon weight="fill" size={18} />}
        </button>
        <button type="button" className="ap-icon" aria-label="Change settings" title="Change settings" onClick={() => setEditing(true)}><GearSixIcon weight="fill" size={18} /></button>
        {onLocked && <button type="button" className="ap-icon" aria-label="Lock this phone" title="Lock this phone" onClick={onLocked}><LockSimpleIcon weight="fill" size={18} /></button>}
      </div>

      <section className={`ap-status-card${now?.hot ? " is-hot" : ""}`} aria-label="Latest check">
        <p className="ap-label">{latest ? day(latest.forecast_date) : "Latest check"}</p>
        <p className="ap-status-head">{now ? now.title : "No check yet"}</p>
        <p className="ap-sub">{now ? now.line : "The first check runs at 9 pm."}</p>
      </section>

      <div className="ap-actions">
        {latest?.card_token && <PillLink href={`/c/${latest.card_token}`} className="ap-wide" mark={<EggChip />}>Open tonight&rsquo;s jobs</PillLink>}
        <PillButton variant={latest?.card_token ? "ghost" : "solid"} className="ap-wide" onClick={checkNow} disabled={status?.kind === "loading"} mark={<EggChip />}>Check now</PillButton>
        <p className="ap-quiet">Buys two forecasts for tomorrow with test money, within your limit</p>
      </div>

      {runs.length > 1 && (
        <div className="ap-group">
          <p className="ap-label">Earlier checks</p>
          <ul className="ap-rows">
            {runs.slice(1).map((r) => (
              <li className="ap-row" key={r.id}>
                <span className="ap-row-t">{day(r.forecast_date)}<span className="ap-row-s">{says(r, settings.thresholdC).title}</span></span>
                {r.card_token && <a className="ap-row-v" href={`/c/${r.card_token}`}>Jobs</a>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="ap-group">
        <p className="ap-label">Your settings</p>
        <dl className="ap-rows">
          <div className="ap-row"><Glyph icon={ThermometerIcon} /><dt className="ap-row-t">Heat limit</dt><dd className="ap-row-v">{settings.thresholdC}&nbsp;°C</dd></div>
          {settings.tasks.map((t) => (
            <div className="ap-row" key={`${t.deadlineLocal}-${t.label}`}><Glyph icon={jobIcon(t.metadata?.templateId)} /><dt className="ap-row-t">{t.label}</dt><dd className="ap-row-v">{t.deadlineLocal}</dd></div>
          ))}
        </dl>
      </div>
      {popup}
    </>
  );
}
