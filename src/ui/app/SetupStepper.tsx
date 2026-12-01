"use client";
import { useEffect, useState, type ReactNode } from "react";
import { ClockIcon, CloudRainIcon, FanIcon, HouseIcon, MapPinIcon, MoonStarsIcon, SunIcon, ThermometerIcon, WarehouseIcon } from "@phosphor-icons/react/dist/ssr";
import { PillButton } from "../kit/PillButton";
import { SelectMenu } from "../kit/SelectMenu";
import { TimeWheel } from "../kit/TimeWheel";
import { EggChip } from "../front/EggChip";
import { TOWNS, townById } from "../../core/towns";
import { taskDefaults, type Housing } from "../../core/defaults";
import { Glyph, jobIcon } from "./Glyph";
import { Modal } from "./Modal";
import { StatusModal, type Status } from "./StatusModal";
import { HOW_SCRIPT, HoldToSpeak, JOB_SCRIPT, SETUP_SCRIPT, sendSpeech } from "./HoldToSpeak";
import type { SpokenSetup } from "../../core/voice";
import { PinInput } from "./PinInput";
import { slugify } from "../../core/slug";
import type { JobWhen } from "../../core/decide";
import { RAIN_RULE, WHEN_BEFORE, WHEN_LABEL } from "../../core/weatherCopy";

export type HouseInput = {
  town: string; houseType: Housing; thresholdC: number; leadHours: number; rainOn?: boolean; coldBelowC?: number | null;
  capRunUsdc?: string; capDayUsdc?: string;
  tasks: { label: string; deadlineLocal: string; templateId?: string; equipmentConfirmed?: boolean; how?: string; when?: JobWhen }[];
};
type Job = { key: string; templateId?: string; label: string; time: string; on: boolean; custom: boolean; how?: string; when: JobWhen };
const WHEN_ICONS = { heat: SunIcon, rain: CloudRainIcon, cold: MoonStarsIcon };
const COLD_DEFAULT = 18;

const HOUSING: { value: Housing; label: string; hint: string; icon: typeof HouseIcon }[] = [
  { value: "open_sided", label: "Open-sided", hint: "Walls are curtains or wire mesh, and air comes in from outside", icon: HouseIcon },
  { value: "controlled", label: "Closed", hint: "Solid walls, with fans or cooling pads moving the air", icon: FanIcon },
  { value: "other", label: "Something else", hint: "Like a deep-litter room or a mix of both", icon: WarehouseIcon },
];
const TOWN_OPTIONS = TOWNS.map((t) => ({ value: t.id, label: t.name, hint: t.state, icon: <Glyph icon={MapPinIcon} /> }));
// Short names for the starting jobs; the full wording is what gets saved.
const SHORT: Record<string, string> = { water: "Drinking water", ventilation: "Ventilation and fans", misting: "Misting check", "feeding-plan": "Feeding plan" };
// Defaults the farmer never has to think about: how far apart the two forecasts may be,
// and how much test USDC one check and one day may spend.
const MARGIN_C = 3, CAP_RUN = "20000", CAP_DAY = "40000";
type Step = "house" | "warning" | "jobs" | "lock";
const pad = (n: number) => String(n).padStart(2, "0");

function jobsFor(housing: Housing, misting: boolean, prev: Job[]): Job[] {
  const base = taskDefaults({ timingMode: "farmer", housing, hasMistingEquipment: misting });
  const kept = new Map(prev.filter((j) => j.templateId).map((j) => [j.templateId!, j]));
  return [...base.map((t): Job => kept.get(t.id) ?? { key: t.id, templateId: t.id, label: t.label, time: "", on: t.selected, custom: false, when: "heat" }), ...prev.filter((j) => j.custom)];
}
const nameOf = (j: Job) => (j.custom ? j.label : SHORT[j.templateId ?? ""] ?? j.label);

// Setting up a house in three short steps; times are picked in a modal.
export function SetupStepper({ initial, submitLabel, busyTitle, failTitle, onSubmit }: { initial?: HouseInput; submitLabel: string; busyTitle: string; failTitle: string; onSubmit: (body: Record<string, unknown>) => Promise<string | null> }) {
  const hadMisting = Boolean(initial?.tasks.some((t) => t.templateId === "misting"));
  // A new house ends with choosing its PIN; changing an existing house skips that step.
  const STEPS: Step[] = initial ? ["house", "warning", "jobs"] : ["house", "warning", "jobs", "lock"];
  const last = STEPS[STEPS.length - 1];
  const [step, setStep] = useState<Step>("house");
  const [name, setName] = useState("");
  const [nameState, setNameState] = useState<"idle" | "checking" | "free" | "taken">("idle");
  const [pin, setPin] = useState("");
  const [town, setTown] = useState(initial?.town ?? "");
  const [housing, setHousing] = useState<Housing>(initial?.houseType ?? "open_sided");
  const [limit, setLimit] = useState(initial?.thresholdC ?? 34);
  const [notice, setNotice] = useState(initial?.leadHours ?? 8);
  const [misting, setMisting] = useState(hadMisting);
  const [jobs, setJobs] = useState<Job[]>(() => {
    const start = jobsFor(initial?.houseType ?? "open_sided", hadMisting, []);
    if (!initial) return start;
    const byTemplate = new Map(initial.tasks.filter((t) => t.templateId).map((t) => [t.templateId!, t]));
    const merged = start.map((j) => { const t = j.templateId ? byTemplate.get(j.templateId) : undefined; return t ? { ...j, label: t.label, time: t.deadlineLocal, on: true, how: t.how, when: t.when ?? "heat" } : { ...j, on: false }; });
    return [...merged, ...initial.tasks.filter((t) => !t.templateId).map((t, i): Job => ({ key: `c${i}`, label: t.label, time: t.deadlineLocal, on: true, custom: true, how: t.how, when: t.when ?? "heat" }))];
  });
  const [rain, setRain] = useState(initial?.rainOn ?? false);
  const [cold, setCold] = useState<number | null>(initial?.coldBelowC ?? null);
  const [editing, setEditing] = useState<{ key: string | null; label: string; time: string; how: string; when: JobWhen } | null>(null);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [voice, setVoice] = useState<Status | null>(null);

  // Rexion checks at 21:00; a job must leave at least `notice` hours, so hours before this one are blocked.
  const earliest = Math.max(0, notice - 3);
  const blockedHour = (h: number) => h < earliest && h < 21;
  const chosen = jobs.filter((j) => j.on);
  const extras = rain || cold !== null;
  const whenOptions = (["heat", ...(rain ? ["rain"] : []), ...(cold !== null ? ["cold"] : [])] as JobWhen[])
    .map((w) => ({ value: w, label: WHEN_LABEL[w], icon: <Glyph icon={WHEN_ICONS[w]} /> }));
  // Switching a warning off moves its jobs back to hot days, so none is left pointing at a warning that is off.
  const dropWhen = (w: JobWhen) => setJobs((js) => js.map((j) => (j.when === w ? { ...j, when: "heat" } : j)));
  const i = STEPS.indexOf(step);
  const slug = slugify(name);
  // Is the link name free? Checked a moment after typing stops.
  useEffect(() => {
    if (initial || slug.length < 3) { setNameState("idle"); return; }
    setNameState("checking");
    const t = setTimeout(async () => {
      try { const r = await fetch(`/api/h/${slug}`); setNameState(r.status === 404 ? "free" : r.ok ? "taken" : "idle"); } catch { setNameState("idle"); }
    }, 350);
    return () => clearTimeout(t);
  }, [slug, initial]);
  const valid: Record<Step, boolean> = {
    house: Boolean(town) && (Boolean(initial) || (slug.length >= 3 && nameState !== "taken" && nameState !== "checking")), warning: true,
    jobs: chosen.length > 0 && chosen.every((j) => j.time && !blockedHour(Number(j.time.slice(0, 2)))) && checked,
    lock: /^\d{4}$/.test(pin),
  };
  const go = (d: number) => { setError(null); setStep(STEPS[Math.min(STEPS.length - 1, Math.max(0, i + d))]); };
  const update = (key: string, patch: Partial<Job>) => setJobs((js) => js.map((j) => (j.key === key ? { ...j, ...patch } : j)));

  function openTime(j: Job | null) {
    const fallback = `${pad(Math.max(earliest, 6))}:00`;
    setEditing(j ? { key: j.key, label: nameOf(j), time: j.time || fallback, how: j.how ?? "", when: j.when } : { key: null, label: "", time: fallback, how: "", when: "heat" });
  }
  function saveTime() {
    if (!editing) return;
    const how = editing.how.replace(/\s+/g, " ").trim() || undefined;
    if (editing.key) update(editing.key, { time: editing.time, on: true, how, when: editing.when });
    else if (editing.label.trim()) setJobs((js) => [...js, { key: `c${Date.now()}`, label: editing.label.trim(), time: editing.time, on: true, custom: true, how, when: editing.when }]);
    setEditing(null);
  }

  const housingName = (h: Housing) => HOUSING.find((x) => x.value === h)?.label ?? h;
  const voiceFailed = (message: string) => setVoice({ kind: "error", title: "That did not come through", line: message });

  // A spoken setup fills the form; the farmer still walks through every step and saves.
  async function heardSetup(audio: Blob) {
    setVoice({ kind: "loading", title: "Listening to what you said" });
    try {
      const { heard, setup } = await sendSpeech<{ setup: SpokenSetup }>(audio, "setup");
      const h = setup.houseType ?? housing;
      const mist = misting || setup.jobs.some((j) => j.kind === "misting");
      let js = jobsFor(h, mist, jobs);
      const rainOn = rain || setup.rainOn === true || setup.jobs.some((j) => j.when === "rain");
      const coldBelow = setup.coldBelowC ?? cold ?? (setup.jobs.some((j) => j.when === "cold") ? COLD_DEFAULT : null);
      for (const sj of setup.jobs) {
        const t = sj.kind !== "other" ? js.find((j) => j.templateId === sj.kind) : undefined;
        if (t) js = js.map((j) => (j.key === t.key ? { ...j, on: true, time: sj.time ?? j.time, when: sj.when } : j));
        else js = [...js, { key: `c${Date.now()}${js.length}`, label: sj.label, time: sj.time ?? "", on: true, custom: true, when: sj.when }];
      }
      setRain(rainOn); setCold(coldBelow);
      if (setup.name && !initial) setName(setup.name);
      if (setup.town) setTown(setup.town);
      setHousing(h); setMisting(mist); setJobs(js);
      if (setup.thresholdC) setLimit(setup.thresholdC);
      if (setup.leadHours) setNotice(setup.leadHours);
      const filled = [
        setup.name && !initial && `Name: ${setup.name}`,
        setup.town && `Town: ${townById(setup.town)?.name}`,
        setup.houseType && `House: ${housingName(setup.houseType)}`,
        setup.thresholdC && `Too hot from ${setup.thresholdC} °C`,
        setup.leadHours && `Workers need ${setup.leadHours} hours`,
        setup.rainOn && "Warn me about rain",
        setup.coldBelowC && `Cold night below ${setup.coldBelowC} °C`,
        ...setup.jobs.map((j) => `${j.label}${j.time ? ` by ${j.time}` : ""}${j.when !== "heat" ? `, ${WHEN_BEFORE[j.when].toLowerCase()}` : ""}`),
      ].filter(Boolean) as string[];
      if (!filled.length) return voiceFailed(`Rexion heard “${heard}” but found nothing to fill in. Try saying your town and heat limit.`);
      setVoice({ kind: "success", title: "Here is what Rexion heard", line: `“${heard}”`, actions: (<>
        <ul className="vs-list">{filled.map((f) => <li key={f}>{f}</li>)}</ul>
        <p className="ap-hint st-center">Check each step before you save. Anything missing, fill in by hand.</p>
        <PillButton className="ap-wide" onClick={() => setVoice(null)} mark={<EggChip />}>Looks right</PillButton>
      </>) });
    } catch (e) { voiceFailed(e instanceof Error ? e.message : "Try again, or fill it in by hand."); }
  }

  async function heardJob(audio: Blob) {
    setVoice({ kind: "loading", title: "Listening to what you said" });
    try {
      const { job } = await sendSpeech<{ job: { label: string | null; time: string | null; when: JobWhen } }>(audio, "job");
      if (!job.label) return voiceFailed("No job was heard. Hold the button and say the job and its time.");
      if (job.when === "rain") setRain(true);
      if (job.when === "cold" && cold === null) setCold(COLD_DEFAULT);
      setEditing((e) => (e ? { ...e, label: e.key ? e.label : job.label!, time: job.time && !blockedHour(Number(job.time.slice(0, 2))) ? job.time : e.time, when: job.when ?? e.when } : e));
      setVoice(null);
    } catch (e) { voiceFailed(e instanceof Error ? e.message : "Try again, or type it."); }
  }

  async function heardHow(audio: Blob) {
    setVoice({ kind: "loading", title: "Listening to what you said" });
    try {
      const { heard } = await sendSpeech<object>(audio, "how");
      setEditing((e) => (e ? { ...e, how: [e.how.trim(), heard].filter(Boolean).join(" ").slice(0, 500) } : e));
      setVoice(null);
    } catch (e) { voiceFailed(e instanceof Error ? e.message : "Try again, or type it."); }
  }

  async function save() {
    setError(null); setBusy(true);
    const message = await onSubmit({
      ...(initial ? {} : { name: name.trim(), pin }),
      town, houseType: housing, thresholdC: limit, marginC: MARGIN_C, leadHours: notice, rainOn: rain, coldBelowC: cold,
      capRunUsdc: initial?.capRunUsdc ?? CAP_RUN, capDayUsdc: initial?.capDayUsdc ?? CAP_DAY, confirmed: true,
      tasks: chosen.map((j) => ({ label: j.label.trim(), deadlineLocal: j.time, ...(j.templateId ? { templateId: j.templateId } : {}), ...(j.templateId === "misting" ? { equipmentConfirmed: true } : {}), ...(j.how ? { how: j.how } : {}), ...(j.when !== "heat" ? { when: j.when } : {}) })),
    });
    setBusy(false);
    if (message) setError(message);
  }

  const head = (title: string, sub?: ReactNode) => (
    <div className="ap-head"><h1 className="ap-title">{title}</h1>{sub && <p className="ap-sub">{sub}</p>}</div>
  );

  return (
    <div className="st">
      <div className="st-progress" aria-label={`Step ${i + 1} of ${STEPS.length}`}>
        {STEPS.map((s, n) => <span key={s} className={n <= i ? "is-on" : ""} />)}
      </div>

      <div className="st-body" key={step}>
        {step === "house" && (<>
          {head("Your house", "Three quick questions about your farm")}
          <div className="vs">
            <HoldToSpeak label="Hold to speak instead" script={SETUP_SCRIPT} onAudio={heardSetup} onError={voiceFailed} disabled={voice?.kind === "loading"} />
            <p className="ap-hint st-center">Tap it to see what to say</p>
          </div>
          {!initial && (
            <div className="ap-group">
              <label className="st-q" htmlFor="house-name">What is your farm called?</label>
              <input id="house-name" className="ap-input" value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} placeholder="House name, like Ade Poultry" aria-label="House name" maxLength={40} />
              <p className={`ap-hint${nameState === "taken" ? " is-bad" : ""}`} aria-live="polite">
                {slug.length < 3 ? "This becomes your house link" : nameState === "taken" ? "That name is taken, try another" : <>rexion.namite.xyz/h/<b>{slug}</b></>}
              </p>
            </div>
          )}
          <div className="ap-group">
            <p className="st-q" id="q-town">Which town is your farm in, or nearest to?</p>
            <SelectMenu label="Town" value={town} placeholder="Choose your town" options={TOWN_OPTIONS} onChange={setTown}
            searchable searchPlaceholder="Search your town or state" empty="No town by that name yet. Choose the nearest town to your farm." />
          </div>
          <div className="ap-group">
            <p className="st-q" id="q-house">What kind of house are your birds in?</p>
          <div className="st-choices" role="radiogroup" aria-labelledby="q-house">
            {HOUSING.map((h) => (
              <button key={h.value} type="button" role="radio" aria-checked={housing === h.value} className="st-choice"
                onClick={() => { setHousing(h.value); setJobs((js) => jobsFor(h.value, misting, js)); }}>
                <Glyph icon={h.icon} /><span className="ap-row-t">{h.label}{h.hint && <span className="ap-row-s">{h.hint}</span>}</span><span className="st-dot" aria-hidden="true" />
              </button>
            ))}
          </div>
          </div>
        </>)}

        {step === "warning" && (<>
          {head("When to warn you", "Rexion checks tomorrow’s weather at 9 pm")}
          <div className="st-set">
            <div className="st-line" role="group" aria-label="Heat limit">
              <Glyph icon={ThermometerIcon} />
              <span className="ap-row-t">Too hot from</span>
              <button type="button" className="ap-step" aria-label="Lower by one degree" onClick={() => setLimit((v) => Math.max(25, v - 1))}>−</button>
              <output aria-live="polite">{limit}&nbsp;°C</output>
              <button type="button" className="ap-step" aria-label="Raise by one degree" onClick={() => setLimit((v) => Math.min(45, v + 1))}>+</button>
            </div>
            <div className="st-line" role="group" aria-label="Hours of notice">
              <Glyph icon={ClockIcon} />
              <span className="ap-row-t">Workers need</span>
              <button type="button" className="ap-step" aria-label="One hour less" onClick={() => setNotice((v) => Math.max(3, v - 1))}>−</button>
              <output aria-live="polite">{notice}&nbsp;hours</output>
              <button type="button" className="ap-step" aria-label="One hour more" onClick={() => setNotice((v) => Math.min(12, v + 1))}>+</button>
            </div>
            <label className="st-line st-toggle">
              <Glyph icon={CloudRainIcon} />
              <span className="ap-row-t">Warn me about rain</span>
              <input className="ap-box" type="checkbox" checked={rain} onChange={(e) => { setRain(e.target.checked); if (!e.target.checked) dropWhen("rain"); }} />
            </label>
            <div className="st-line st-toggle" role="group" aria-label="Cold night warning">
              <Glyph icon={MoonStarsIcon} />
              <label className="ap-row-t" htmlFor="cold-on">{cold === null ? "Warn me about a cold night" : "Cold night below"}</label>
              {cold !== null && (<>
                <button type="button" className="ap-step" aria-label="Lower by one degree" onClick={() => setCold((v) => Math.max(5, (v ?? COLD_DEFAULT) - 1))}>−</button>
                <output aria-live="polite">{cold}&nbsp;°C</output>
                <button type="button" className="ap-step" aria-label="Raise by one degree" onClick={() => setCold((v) => Math.min(30, (v ?? COLD_DEFAULT) + 1))}>+</button>
              </>)}
              <input id="cold-on" className="ap-box" type="checkbox" checked={cold !== null} onChange={(e) => { setCold(e.target.checked ? COLD_DEFAULT : null); if (!e.target.checked) dropWhen("cold"); }} />
            </div>
          </div>
          <p className="ap-hint st-center">So the first job can be at {pad(earliest)}:00{rain && <><br />{RAIN_RULE}</>}</p>
        </>)}

        {step === "jobs" && (<>
          {head(extras ? "Jobs to get ready" : "Jobs before a hot day", extras ? "Tap a time to set it, say how it is done and what it is for" : "Tap a time to set it and say how it is done")}
          <ul className="ap-rows">
            {jobs.map((j) => (
              <li className={`ap-row st-job${j.on ? "" : " is-off"}`} key={j.key}>
                <label className="ap-boxwrap"><input className="ap-box" type="checkbox" checked={j.on} onChange={(e) => update(j.key, { on: e.target.checked })} aria-label={`Use: ${nameOf(j)}`} /></label>
                <Glyph icon={jobIcon(j.custom ? null : j.templateId, j.when)} />
                <span className="ap-row-t">{nameOf(j)}{extras && j.on && <span className="ap-row-s">{WHEN_BEFORE[j.when]}</span>}{j.how && <span className="ap-row-s st-how">{j.how}</span>}</span>
                <button type="button" className="st-time" onClick={() => openTime(j)} disabled={!j.on}>{j.time || "Set time"}<ClockIcon weight="fill" size={14} aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
          <div className="ap-more">
            <label className="ap-check"><input className="ap-box" type="checkbox" checked={misting} onChange={(e) => { setMisting(e.target.checked); setJobs((js) => jobsFor(housing, e.target.checked, js)); }} />I have misting</label>
            <button type="button" className="ap-link" onClick={() => openTime(null)}>Add your own job</button>
          </div>
          <label className="ap-check"><input className="ap-box" type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />I&rsquo;ve checked these jobs and times</label>
        </>)}

        {step === "lock" && (<>
          {head("Lock your house", "Choose a 4-digit PIN. You will need it to open your house on another phone")}
          <PinInput value={pin} onChange={setPin} label="PIN" autoFocus />
          <p className="ap-hint st-center">This phone will remember it after you save</p>
        </>)}
      </div>

      <div className="st-nav">
        {step === last
          ? <PillButton className="ap-wide" onClick={save} disabled={!valid[last] || busy} mark={<EggChip />}>{busy ? "Saving…" : submitLabel}</PillButton>
          : <PillButton className="ap-wide" onClick={() => go(1)} disabled={!valid[step]} mark={<EggChip />}>Next</PillButton>}
        {i > 0 && <button type="button" className="ap-link" onClick={() => go(-1)}>Back</button>}
      </div>

      <StatusModal
        status={busy ? { kind: "loading", title: busyTitle } : error ? { kind: "error", title: failTitle, line: error, actions: (
<>
          <PillButton className="ap-wide" onClick={save} mark={<EggChip />}>Try again</PillButton>
          <button type="button" className="ap-link" onClick={() => setError(null)}>Close</button>
        </>) } : null}
        onClose={() => setError(null)} />

      <StatusModal status={voice} onClose={() => setVoice(null)} />

      <Modal open={editing !== null} title={editing?.key ? editing.label : "Your own job"} onClose={() => setEditing(null)}>
        {editing && (<>
          {!editing.key && <HoldToSpeak label="Hold to say the job" script={JOB_SCRIPT} onAudio={heardJob} onError={voiceFailed} disabled={voice?.kind === "loading"} />}
          {!editing.key && <input className="ap-input" placeholder="What needs doing" value={editing.label} onChange={(e) => setEditing({ ...editing, label: e.target.value })} aria-label="Job name" autoFocus />}
          {extras && (
            <div className="vs">
              <p className="ap-label" id="job-when">Needed before</p>
              <SelectMenu label="Needed before" value={editing.when} options={whenOptions} onChange={(w) => setEditing({ ...editing, when: w as JobWhen })} />
            </div>
          )}
          <TimeWheel value={editing.time} onChange={(t) => setEditing({ ...editing, time: t })} blockedHour={blockedHour} />
          <div className="vs">
            <p className="ap-label">How your workers do it, on your farm (optional)</p>
            <textarea className="ap-input ap-area" rows={3} maxLength={500} value={editing.how} onChange={(e) => setEditing({ ...editing, how: e.target.value })}
              placeholder="Like: fill the two big tanks from the borehole, then open every drinker line" aria-label="How your workers do it" />
            <HoldToSpeak label="Hold to say how" script={HOW_SCRIPT} onAudio={heardHow} onError={voiceFailed} disabled={voice?.kind === "loading"} />
          </div>
          <div className="ap-actions">
            <PillButton className="ap-wide" onClick={saveTime} disabled={!editing.key && !editing.label.trim()} mark={<EggChip />}>Done</PillButton>
            <button type="button" className="ap-link" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </>)}
      </Modal>
    </div>
  );
}
