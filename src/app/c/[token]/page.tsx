import type { Metadata } from "next";
import { gradeLine } from "../../../core/gradeCopy";
import { notFound } from "next/navigation";
import { databaseUrl } from "../../../config";
import { makeDatabase } from "../../../db/queries";
import { townById } from "../../../core/towns";
import { AppShell } from "../../../ui/app/AppShell";
import { ShareButton } from "../../../ui/app/ShareButton";
import { JobDeck } from "../../../ui/app/JobDeck";
import { NotifyButton } from "../../../ui/app/NotifyButton";
import { WhatsAppForm } from "../../../ui/app/WhatsAppForm";
import { JOB_HOW } from "../../../core/jobHow";
import { firedKinds, jobWhen } from "../../../core/decide";
import { RAIN_RULE, WHEN_LABEL, weatherLines } from "../../../core/weatherCopy";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Job card · Rexion", robots: { index: false, follow: false } };

const PROVIDER: Record<string, { name: string; short: string }> = {
  "zk-sky-forecast2": { name: "MET Norway", short: "EC" },
  "wxf-7timer": { name: "7Timer", short: "GFS" },
};
const MODEL: Record<string, string> = { ecmwf: "ECMWF model", gfs: "GFS model" };
const temp = (n: number) => (Math.round(n * 10) / 10).toString();
const usdc = (base: unknown) => (Number(base) / 1_000_000).toFixed(2);
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export default async function JobCard({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{48}$/.test(token)) notFound();
  const card = await makeDatabase(databaseUrl()).cardForToken(token);
  if (!card) notFound();
  const town = townById(card.town)?.name ?? card.town;
  const heatJobs = Boolean(card.showTasks);
  const fired = firedKinds(heatJobs, card.conditions);
  // Only the jobs whose warning fired; a card can mix heat, rain and cold night jobs.
  const tasks = card.tasks.filter(t => fired.has(jobWhen(t.metadata)));
  const showTasks = fired.size > 0;
  const mixed = new Set(tasks.map(t => jobWhen(t.metadata))).size > 1;
  const temps = card.purchases.filter(p => p.usable && p.temp_max_c !== null).map(p => Number(p.temp_max_c));
  const high = temps.length ? Math.max(...temps) : null;
  const lows = card.purchases.filter(p => p.usable && p.temp_min_c !== null).map(p => Number(p.temp_min_c));
  const low = card.conditions.cold && lows.length ? Math.min(...lows) : null;
  const weather = weatherLines(card.conditions, card.coldBelowC);
  const threshold = Number(card.thresholdC);
  const base = process.env.TELEGRAPH_BASE_URL?.replace(/\/$/, "");
  const signal = (hash: unknown) => (typeof hash === "string" && base ? `${base}/engine/v1/signal/${hash}` : null);
  const paid = card.purchases.filter(p => Number(p.cost_usdc) > 0);
  const graded = card.grade ? gradeLine(card.grade.verdict, card.grade.observedC) : null;
  // The guide lines and sources are heat advice, so they apply only to hot-day jobs.
  const heatGuide = (t: typeof tasks[number]) => jobWhen(t.metadata) === "heat";
  const sources = [...new Map(tasks.filter(heatGuide).flatMap(t => t.metadata?.sources ?? []).map(s => [s.id, s])).values()];

  const heatWhy = card.result === "heat_job"
    ? `Your heat line is ${temp(threshold)} °C, so get these jobs done before the heat.`
    : card.result === "check_disagree"
      ? showTasks
        ? `The two forecasts are more than ${temp(Number(card.marginC))} °C apart and one reaches your ${temp(threshold)} °C heat line, so prepare anyway.`
        : `The two forecasts are too far apart to trust either. Check the weather yourself in the morning.`
      : card.result === "check_cap"
        ? "Rexion reached its spending limit before it had both forecasts. Check the weather yourself in the morning."
        : card.result === "quiet"
          ? `Both forecasts stay under your ${temp(threshold)} °C heat line.`
          : "Rexion could not get two usable forecasts. Check the weather yourself in the morning.";
  const why = [heatWhy, ...weather.map(w => w.line), card.conditions.rain ? RAIN_RULE : null].filter(Boolean).join(" ");

  return (
    <AppShell>
      <div className="ap-head">
        <h1 className={`ap-title${showTasks ? " is-hot" : ""}`}>{showTasks ? "Jobs for tomorrow" : "Check the weather"}</h1>
        <p className="ap-sub">{town}, {day(card.forecastDate)}{high !== null ? `, up to ${temp(high)} °C` : ""}{low !== null ? `, down to ${temp(low)} °C at night` : ""}</p>
      </div>
      {weather.length > 0 && (
        <ul className="ap-reasons">
          {heatJobs && <li><b>Hot day.</b> Up to {high !== null ? temp(high) : temp(threshold)} °C tomorrow.</li>}
          {weather.map(w => <li key={w.kind}><b>{w.title}.</b> {w.line}</li>)}
        </ul>
      )}

      {showTasks && (
        <div className="ap-group">
          {tasks.length === 0 && <p className="ap-hint st-center">No jobs are set for this. Add them in your house settings.</p>}
          {tasks.length > 0 && <JobDeck token={token} done={card.done} tasks={tasks.map(t => ({
            position: t.position, label: t.label, deadlineLocal: t.deadlineLocal, condition: heatGuide(t) ? t.metadata?.condition ?? null : null, templateId: t.metadata?.templateId ?? null,
            how: t.metadata?.how ?? null, guide: t.metadata?.templateId && heatGuide(t) ? JOB_HOW[t.metadata.templateId] ?? null : null, source: heatGuide(t) ? t.metadata?.sources?.[0]?.title ?? null : null,
            tag: mixed ? WHEN_LABEL[jobWhen(t.metadata)] : null, when: jobWhen(t.metadata),
          }))} />}
          <div className="ap-actions">
            <ShareButton title={`Rexion job card for ${town}`} text={`Jobs for ${day(card.forecastDate)} in ${town}`} />
            <NotifyButton path={`/api/cards/${token}/push`} storeKey={`rexion-push:worker:${card.houseId}`} offLabel="Tell me on this phone when there are new jobs" onLabel="This phone gets the next cards" />
            <WhatsAppForm path={`/api/cards/${token}/whatsapp`} storeKey={`rexion-wa:worker:${card.houseId}`} />
          </div>
        </div>
      )}

      <details className="ap-details">
        <summary>Why, and what Rexion bought</summary>
        <div className="ap-details-body">
          <p className="ap-hint">{why}</p>
          {graded && (
            <div className="ap-group">
              <p className="ap-label">What happened</p>
              <p className={`ap-hint ap-graded${graded.right === false ? " is-wrong" : ""}`}>{graded.text} Measured {card.grade!.obsKind === "station" ? "at the nearest weather station" : "from the day's recorded weather for the town"}, bought the next morning through Telegraph.</p>
            </div>
          )}
      <div className="ap-group">
            <p className="ap-label">What Rexion bought</p>
            <ul className="ap-rows">
              {card.purchases.map((p, i) => {
                const who = PROVIDER[String(p.miner_slug)];
                const link = signal(p.signal_hash);
                return (
                  <li className="ap-row" key={i}>
                    <span className="ap-row-t">{who?.name ?? String(p.miner_slug)}, {MODEL[String(p.family)] ?? String(p.family)}
                      <span className="ap-row-s">{p.usable && p.temp_min_c !== null ? `Night ${temp(Number(p.temp_min_c))} °C, ` : ""}{p.usable && p.rain !== null ? (p.rain ? "rain, " : "no rain, ") : ""}{usdc(p.cost_usdc)} USDC{typeof p.receipt_hash === "string" ? `, receipt ${p.receipt_hash.slice(0, 10)}…` : ""}{link && <>, <a href={link} target="_blank" rel="noopener noreferrer">public record</a></>}</span>
                    </span>
                    <span className="ap-row-v">{p.usable && p.temp_max_c !== null ? `${temp(Number(p.temp_max_c))} °C` : "Not used"}</span>
                  </li>
                );
              })}
            </ul>
            <p className="ap-hint">{paid.length} paid answers through Telegraph, {usdc(card.costUsdc)} USDC in total.</p>
          </div>

          {showTasks && sources.length > 0 && (
            <div className="ap-group">
              <p className="ap-label">Where the jobs come from</p>
              <ul className="ap-rows">
                {sources.map(s => <li className="ap-row" key={s.id}><a className="ap-row-t ap-src" href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></li>)}
              </ul>
            </div>
          )}

        </div>
      </details>

      <p className="ap-quiet">A preparation reminder from the outdoor forecast for {town}. It is not a reading of your house and not veterinary advice.</p>
    </AppShell>
  );
}
