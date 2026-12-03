"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { PillButton, PillLink } from "../kit/PillButton";
import { EggChip } from "../front/EggChip";
import { townById } from "../../core/towns";
import { SetupStepper, type HouseInput } from "./SetupStepper";
import { CheckCircleIcon, CheckIcon, ClockCounterClockwiseIcon, XCircleIcon, CopyIcon, GearSixIcon, HouseIcon, ListChecksIcon, LockSimpleIcon, PaperPlaneTiltIcon, SignOutIcon, ThermometerIcon, XIcon } from "@phosphor-icons/react/dist/ssr";
import { AppLoader } from "./AppLoader";
import { StatusModal, type Status } from "./StatusModal";
import { AppCard } from "./AppShell";
import { AppHeader } from "./AppHeader";
import { CHANGE_SCRIPT, HoldToSpeak, sendSpeech } from "./HoldToSpeak";
import type { SpokenChange } from "../../core/voice";
import { gradeLine, houseScore, type GradeLine } from "../../core/gradeCopy";
import { NotifyButton, forgetPush } from "./NotifyButton";
import { WhatsAppForm } from "./WhatsAppForm";
import { anyCondition, type Conditions } from "../../core/decide";
import { weatherLines, weatherTitle } from "../../core/weatherCopy";

type Run = { id: string; forecast_date: string; result: string | null; show_tasks: boolean | null; conditions?: Conditions | null; status: string; card_token: string | null;
  verdict?: string | null; observed_max_c?: number | null; provider_errors?: { family: string; errorC: number }[] | null };
type SavedTask = { label: string; deadlineLocal: string; metadata?: { templateId?: string | null; how?: string; when?: "rain" | "cold" } };
type Settings = Omit<HouseInput, "tasks"> & { tasks: SavedTask[]; marginC?: number; name?: string | null; slug?: string | null };
const HOUSE_NAMES: Record<string, string> = { open_sided: "Open-sided", controlled: "Closed", other: "Something else" };

// Greets by the phone's own clock.
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

// The focal line for a check, and the quiet sentence that explains it. On a night that is not hot,
// rain or cold takes the title.
function says(run: Run, limit: number): { title: string; line: string; hot: boolean } {
  const weather = weatherTitle(run.conditions);
  if (run.result === "quiet" && weather) return { title: weather, line: `Not too hot: both forecasts stay under ${limit} °C.`, hot: true };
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

const MODEL_NAME: Record<string, string> = { ecmwf: "ECMWF", gfs: "GFS" };

// One graded line, with a tick when Rexion was right and a cross when it was not.
function Graded({ g, className }: { g: GradeLine; className?: string }) {
  return (
    <span className={`hm-grade${g.right === false ? " is-wrong" : ""}${className ? ` ${className}` : ""}`}>
      {g.right === true && <CheckCircleIcon weight="fill" size={16} aria-hidden="true" />}
      {g.right === false && <XCircleIcon weight="fill" size={16} aria-hidden="true" />}
      {g.text}
    </span>
  );
}

// The farmer's private page. Opened by name with a PIN (the phone keeps a key), or by an older secret link
// whose key lives after #, so it never reaches server logs.
export function HouseClient({ id, token, slug, onLock, onLogout }: { id: string; token?: string; slug?: string; onLock?: () => void; onLogout?: () => void }) {
  const [key, setKey] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "denied" | "error">("loading");
  const [status, setStatus] = useState<Status | null>(null);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  // The speak bar shows in full first, then shrinks to a round button so it stops covering the page.
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    if (editing) { setCompact(false); return; }
    const t = window.setTimeout(() => setCompact(true), 2500);
    return () => window.clearTimeout(t);
  }, [editing]);
  const [panel, setPanel] = useState(false);

  // A key that stops working (PIN changed elsewhere) sends the phone back to the PIN screen.
  const lockedRef = useRef(onLock);
  lockedRef.current = onLock;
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

  async function save(body: Record<string, unknown>, quiet = false) {
    if (!key) return "Open this page from your house link.";
    try {
      const res = await fetch(`/api/houses/${id}`, { method: "PATCH", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return typeof data.error === "string" ? data.error : "Your changes could not be saved.";
      setEditing(false); await load(key);
      if (!quiet) setStatus({ kind: "success", title: "Changes saved", line: "The next check uses your new settings." });
      return null;
    } catch { return "Your changes could not be saved. Check your connection."; }
  }

  if (state === "loading") return <AppCard><AppLoader label="Opening your house" /></AppCard>;
  if (state === "denied") return (
    <AppCard><div className="ap-head"><h1 className="ap-title">This link does not open a house</h1><p className="ap-sub">Open the full link you saved when you set up your house. It ends with a long code after #.</p></div></AppCard>
  );
  if (state === "error" || !settings) return <AppCard><div className="ap-head"><h1 className="ap-title">Your house could not load</h1><p className="ap-sub">Refresh the page in a minute.</p></div></AppCard>;

  const s = settings;
  const town = townById(s.town)?.name ?? s.town;
  const latest = runs[0];
  const now = latest ? says(latest, s.thresholdC) : null;
  const tasks = s.tasks.map((t) => ({ label: t.label, deadlineLocal: t.deadlineLocal, templateId: t.metadata?.templateId ?? undefined, how: t.metadata?.how, when: t.metadata?.when }));
  const initial: HouseInput = { town: s.town, houseType: s.houseType, thresholdC: s.thresholdC, leadHours: s.leadHours, rainOn: s.rainOn ?? false, coldBelowC: s.coldBelowC ?? null, capRunUsdc: s.capRunUsdc, capDayUsdc: s.capDayUsdc, tasks };
  const hasJobs = (r: Run) => Boolean(r.card_token && (r.show_tasks || anyCondition(r.conditions)));
  const cardLink = latest && hasJobs(latest) ? `/c/${latest.card_token}` : null;
  // The newest card that has jobs on it, for sending to workers even after a quiet night.
  const lastJobs = runs.find(hasJobs);
  const extra = latest ? weatherLines(latest.conditions, s.coldBelowC) : [];
  const warns = [`warns at ${s.thresholdC}\u00a0°C`, s.rainOn && "rain", s.coldBelowC != null && `nights below ${s.coldBelowC}\u00a0°C`].filter(Boolean).join(", ");
  const lastGraded = runs.map((run) => ({ run, line: gradeLine(run.verdict, run.observed_max_c) })).find((x): x is { run: Run; line: GradeLine } => x.line !== null);
  const score = houseScore(runs);
  const houseLink = () => (slug ? `${window.location.origin}/h/${slug}` : window.location.href);

  async function copyLink() {
    try { await navigator.clipboard.writeText(houseLink()); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); }
  }
  async function sendCard() {
    if (!lastJobs) return setStatus({ kind: "success", title: "No job cards yet", line: "When Rexion finds a hot day, the jobs for your workers appear here, ready to send. Each check happens at 9 pm, or tap Check now." });
    const url = `${window.location.origin}/c/${lastJobs.card_token}`;
    try {
      if (navigator.share) { await navigator.share({ title: `Rexion jobs for ${town}`, url }); return; }
      await navigator.clipboard.writeText(url);
      setStatus({ kind: "success", title: "Link copied", line: "Paste it into WhatsApp or a text message for your workers." });
    } catch (e) { if (!(e instanceof Error && e.name === "AbortError")) setStatus({ kind: "error", title: "Could not copy the link", line: "Open tonight's jobs and copy the address from the browser bar." }); }
  }

  // A spoken change: read it against the current settings, list what would change, save only on confirm.
  async function heardChange(audio: Blob) {
    setStatus({ kind: "loading", title: "Listening to what you said" });
    try {
      const current = { town: s.town, houseType: s.houseType, thresholdC: s.thresholdC, leadHours: s.leadHours, jobs: tasks.map((t) => ({ label: t.label, time: t.deadlineLocal, ...(t.how ? { how: t.how } : {}) })) };
      const { heard, change } = await sendSpeech<{ change: SpokenChange }>(audio, "change", current);
      const lines: string[] = [];
      const next = { ...initial, tasks: tasks.map((t) => ({ ...t })) as HouseInput["tasks"] };
      if (change.town && change.town !== s.town) { next.town = change.town; lines.push(`Town: ${town} to ${townById(change.town)?.name}`); }
      if (change.houseType && change.houseType !== s.houseType) { next.houseType = change.houseType; lines.push(`House: ${HOUSE_NAMES[change.houseType]}`); }
      if (change.thresholdC && change.thresholdC !== s.thresholdC) { next.thresholdC = change.thresholdC; lines.push(`Too hot from ${s.thresholdC} to ${change.thresholdC} °C`); }
      if (change.leadHours && change.leadHours !== s.leadHours) { next.leadHours = change.leadHours; lines.push(`Workers need ${change.leadHours} hours`); }
      const removed = new Set<number>();
      for (const e of change.jobs) {
        if (e.index === null) { next.tasks.push({ label: e.label!, deadlineLocal: e.time ?? "", ...(e.how ? { how: e.how } : {}) }); lines.push(`New job: ${e.label}${e.time ? ` by ${e.time}` : ", needs a time"}`); continue; }
        const t = next.tasks[e.index]; const was = tasks[e.index];
        if (e.remove) { removed.add(e.index); lines.push(`Remove: ${was.label}`); continue; }
        if (e.label && e.label !== was.label) { t.label = e.label; t.templateId = undefined; lines.push(`Rename: ${was.label} to ${e.label}`); }
        if (e.time && e.time !== was.deadlineLocal) { t.deadlineLocal = e.time; lines.push(`${t.label}: ${was.deadlineLocal} to ${e.time}`); }
        if (e.how && e.how !== was.how) { t.how = e.how; lines.push(`How to do ${t.label}: “${e.how}”`); }
      }
      next.tasks = next.tasks.filter((_, i) => !removed.has(i));
      if (!lines.length) return setStatus({ kind: "error", title: "Nothing to change", line: `Rexion heard “${heard}” but found nothing to change. Try “warn me at 35 degrees”.` });
      if (next.tasks.some((t) => !t.deadlineLocal)) return setStatus({ kind: "error", title: "That job needs a time", line: `Rexion heard “${heard}”. Say the job again with a time, like “by 5:30 in the morning”.` });
      const apply = async () => {
        setStatus({ kind: "loading", title: "Saving your changes" });
        const body = { town: next.town, houseType: next.houseType, thresholdC: next.thresholdC, marginC: s.marginC ?? 3, leadHours: next.leadHours, rainOn: s.rainOn ?? false, coldBelowC: s.coldBelowC ?? null, capRunUsdc: s.capRunUsdc, capDayUsdc: s.capDayUsdc, confirmed: true,
          tasks: next.tasks.map((t) => ({ label: t.label, deadlineLocal: t.deadlineLocal, ...(t.templateId ? { templateId: t.templateId } : {}), ...(t.templateId === "misting" ? { equipmentConfirmed: true } : {}), ...(t.how ? { how: t.how } : {}), ...(t.when && t.when !== "heat" ? { when: t.when } : {}) })) };
        const err = await save(body, true);
        setStatus(err ? { kind: "error", title: "Your changes could not be saved", line: err } : { kind: "success", title: "Changes saved", line: "The next check uses your new settings." });
      };
      setStatus({ kind: "success", title: "Here is what will change", line: `“${heard}”`, actions: (<>
        <ul className="vs-list">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
        <PillButton className="ap-wide" onClick={apply} mark={<EggChip />}>Make these changes</PillButton>
        <button type="button" className="ap-link" onClick={() => setStatus(null)}>Cancel</button>
      </>) });
    } catch (e) { setStatus({ kind: "error", title: "That did not come through", line: e instanceof Error ? e.message : "Try again, or change it in settings." }); }
  }

  const logOut = () => setStatus({ kind: "success", title: `Log out of ${s.name ?? town}?`, line: "This phone will forget your house. To open it again, type its name and your PIN. To keep it on this phone but need the PIN, use Lock instead.", actions: (<>
    <PillButton className="ap-wide" onClick={async () => { setStatus(null); await forgetPush(`/api/houses/${id}/push`, key ?? undefined, `rexion-push:farmer:${id}`); onLogout?.(); }} mark={<EggChip />}>Log out</PillButton>
    <button type="button" className="ap-link" onClick={() => setStatus(null)}>Stay logged in</button>
  </>) });

  const popup = <StatusModal status={status} onClose={() => setStatus(null)} />;
  const nav = (
    <nav className="hm-nav" aria-label="House">
      <button type="button" className={`hm-link${editing ? "" : " is-on"}`} aria-current={editing ? undefined : "page"} onClick={() => setEditing(false)}><HouseIcon weight="fill" size={18} /><span>Home</span></button>
      <button type="button" className={`hm-link${panel ? " is-on" : ""}`} aria-expanded={panel} onClick={() => setPanel((p) => !p)}><ClockCounterClockwiseIcon weight="fill" size={18} /><span>Earlier checks</span></button>
      <button type="button" className={`hm-link${editing ? " is-on" : ""}`} aria-current={editing ? "page" : undefined} onClick={() => setEditing(true)}><GearSixIcon weight="fill" size={18} /><span>Settings</span></button>
    </nav>
  );

  return (
    <div className={`hm${panel ? " has-panel" : ""}`}>
      <aside className="hm-rail">
        <AppHeader />
        {nav}
        <div className="hm-farm">
          <p className="hm-farm-name">{s.name ?? town}</p>
          <p className="ap-row-s">{town} · {HOUSE_NAMES[s.houseType]}</p>
          <div className="hm-farm-tools">
            <button type="button" className="ap-icon" aria-label={copied ? "House link copied" : "Copy my house link"} title="Copy my house link" onClick={copyLink}>{copied ? <CheckIcon weight="bold" size={18} /> : <CopyIcon weight="fill" size={18} />}</button>
            {onLock && <button type="button" className="ap-icon" aria-label="Lock this phone" title="Lock this phone: your PIN is needed to open the house again" onClick={onLock}><LockSimpleIcon weight="fill" size={18} /></button>}
            {onLogout && <button type="button" className="ap-icon hm-logout" aria-label="Log out" title="Log out" onClick={logOut}><SignOutIcon weight="bold" size={18} /><span>Log out</span></button>}
          </div>
        </div>
      </aside>

      <main className="hm-main">
        <div className="hm-center">
          {editing ? (<>
            <SetupStepper initial={initial} submitLabel="Save changes" busyTitle="Saving your changes" failTitle="Your changes could not be saved" onSubmit={(b) => save(b)} />
            <div className="ap-actions"><button type="button" className="ap-link" onClick={() => setEditing(false)}>Cancel</button></div>
          </>) : (<>
            <img className="ap-egg-top hm-egg" src="/egg-whole.webp" alt="" width={61} height={80} aria-hidden="true" />
            <div className="ap-head">
              <h1 className="ap-title hm-title">{greeting()}, {s.name ?? town}</h1>
              <p className="ap-sub">{town} · {warns}</p>
            </div>

            <section className={`ap-status-card hm-status${now?.hot ? " is-hot" : ""}`} aria-label="Latest check">
              <p className="ap-label">{latest ? `Latest check · ${day(latest.forecast_date)}` : "Latest check"}</p>
              <p className="ap-status-head">{now ? now.title : "No check yet"}</p>
              <p className="ap-sub">{now ? now.line : "The first check runs at 9 pm."}</p>
              {extra.map((w) => <p key={w.kind} className="ap-sub hm-extra">{latest?.result !== "quiet" && <b>{w.title}. </b>}{w.line}</p>)}
              {lastGraded && <p className="hm-last"><span className="hm-last-day">{day(lastGraded.run.forecast_date)}:</span> <Graded g={lastGraded.line} /></p>}
            </section>

            <div className="hm-actions">
              {cardLink && (
                <a className="hm-act is-main" href={cardLink}>
                  <span className="jd-icon hm-act-icon" aria-hidden="true"><ListChecksIcon weight="fill" size={22} /></span>
                  <span className="hm-act-t">Tonight&rsquo;s jobs</span><span className="hm-act-s">Open the cards for your workers</span>
                </a>
              )}
              <button type="button" className={`hm-act${cardLink ? "" : " is-main"}`} onClick={checkNow} disabled={status?.kind === "loading"}>
                <span className="jd-icon hm-act-icon" aria-hidden="true"><ThermometerIcon weight="fill" size={22} /></span>
                <span className="hm-act-t">Check now</span><span className="hm-act-s">Buy tomorrow&rsquo;s two forecasts, within your limit</span>
              </button>
              <button type="button" className="hm-act" onClick={sendCard}>
                <span className="jd-icon hm-act-icon" aria-hidden="true"><PaperPlaneTiltIcon weight="fill" size={22} /></span>
                <span className="hm-act-t">Send to a worker</span>
                <span className="hm-act-s">{!lastJobs ? "Ready after a check that finds jobs" : lastJobs === latest ? "Share tonight\u2019s cards on WhatsApp" : `Share the last cards, ${day(lastJobs.forecast_date)}`}</span>
              </button>
            </div>
            {key && <div className="hm-notify"><NotifyButton path={`/api/houses/${id}/push`} auth={key} storeKey={`rexion-push:farmer:${id}`} offLabel={s.rainOn || s.coldBelowC != null ? "Tell me on this phone when tomorrow needs jobs" : "Tell me on this phone when tomorrow is hot"} onLabel={s.rainOn || s.coldBelowC != null ? "This phone gets a message when there are jobs" : "This phone gets a message on hot evenings"} /></div>}
            {key && <div className="hm-notify"><WhatsAppForm path={`/api/houses/${id}/whatsapp`} auth={key} storeKey={`rexion-wa:farmer:${id}`} /></div>}
          </>)}
        </div>
        {!editing && (
          <div className={`hm-bar${compact ? " is-compact" : ""}`}>
            <HoldToSpeak label="Hold to change something" script={CHANGE_SCRIPT} onAudio={heardChange}
              onError={(m) => setStatus({ kind: "error", title: "That did not come through", line: m })} disabled={status?.kind === "loading"} />
          </div>
        )}
      </main>

      <aside className="hm-panel" aria-label="Earlier checks" hidden={!panel}>
        <div className="hm-panel-head">
          <p className="hm-panel-title">Earlier checks</p>
          <button type="button" className="ap-icon" aria-label="Close earlier checks" onClick={() => setPanel(false)}><XIcon weight="bold" size={16} /></button>
        </div>
        {score && (
          <div className="hm-score" aria-label="How Rexion has done here">
            <p className="hm-score-big">{score.nights ? <>Right on <strong>{score.right} of {score.nights}</strong> {score.nights === 1 ? "night" : "nights"}</> : "Graded each morning"}</p>
            <p className="hm-score-s">Checked against what the temperature reached in {town}.{score.models.length > 0 && <> On average {score.models.map((m) => `${MODEL_NAME[m.family] ?? m.family} was off by ${m.offC} °C`).join(", ")}.</>}</p>
          </div>
        )}
        {runs.length ? (
          <ul className="hm-runs">
            {runs.map((r) => {
              const say = says(r, s.thresholdC);
              const body = (<>
                <span className="hm-run-t"><span className="hm-run-day">{day(r.forecast_date)}</span><span className={`hm-run-say${say.hot ? " is-hot" : ""}`}>{say.title}</span>
                  {(() => { const g = gradeLine(r.verdict, r.observed_max_c); return g ? <Graded g={g} className="is-small" /> : null; })()}</span>
                {r.card_token && <span className="hm-mini" aria-hidden="true"><span className="hm-mini-rule" /><span className="hm-mini-l" /><span className="hm-mini-l is-short" /></span>}
              </>);
              return <li key={r.id}>{r.card_token ? <a className="hm-run" href={`/c/${r.card_token}`} aria-label={`${day(r.forecast_date)}, ${say.title}, open the jobs`}>{body}</a> : <div className="hm-run">{body}</div>}</li>;
            })}
          </ul>
        ) : <p className="ap-hint hm-empty">No checks yet. The first runs at 9 pm.</p>}
        <div className="hm-panel-foot"><PillButton className="ap-wide" onClick={checkNow} disabled={status?.kind === "loading"} mark={<EggChip />}>Check now</PillButton></div>
      </aside>
      {popup}
    </div>
  );
}
