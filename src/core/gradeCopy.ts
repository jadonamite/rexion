// How a graded check reads to the farmer: what the day reached, and whether Rexion was right.
import type { Verdict } from "./grade";

const t = (c: number) => (Math.round(c * 10) / 10).toString();

export type GradeLine = { right: boolean | null; text: string };

export function gradeLine(verdict: string | null | undefined, observedC: number | null | undefined): GradeLine | null {
  if (!verdict || observedC === null || observedC === undefined || !Number.isFinite(Number(observedC))) return null;
  const c = t(Number(observedC));
  switch (verdict as Verdict) {
    case "hit": return { right: true, text: `It reached ${c} °C. The warning was right.` };
    case "correct_quiet": return { right: true, text: `It reached ${c} °C. Right to stay quiet.` };
    case "false_alarm": return { right: false, text: `It only reached ${c} °C. A false alarm.` };
    case "miss": return { right: false, text: `It reached ${c} °C. Rexion missed this one.` };
    default: return { right: null, text: `It reached ${c} °C.` };
  }
}

export type ScoreRun = { forecast_date: string; verdict?: string | null; provider_errors?: { family: string; errorC: number }[] | null };
export type Score = { nights: number; right: number; models: { family: string; offC: number; days: number }[] };

// One graded night per date (the newest run of that date), and each model's average miss in °C.
export function houseScore(runs: ScoreRun[]): Score | null {
  const byDate = new Map<string, ScoreRun>();
  for (const r of runs) if (r.verdict && !byDate.has(r.forecast_date)) byDate.set(r.forecast_date, r);
  const nights = [...byDate.values()];
  if (!nights.length) return null;
  const judged = nights.filter(r => r.verdict !== "manual_check");
  const errs = new Map<string, number[]>();
  for (const r of nights) for (const e of r.provider_errors ?? []) if (Number.isFinite(e.errorC)) errs.set(e.family, [...(errs.get(e.family) ?? []), Math.abs(e.errorC)]);
  return {
    nights: judged.length,
    right: judged.filter(r => r.verdict === "hit" || r.verdict === "correct_quiet").length,
    models: [...errs].map(([family, l]) => ({ family, days: l.length, offC: Math.round((l.reduce((a, b) => a + b, 0) / l.length) * 10) / 10 })).sort((a, b) => a.family.localeCompare(b.family)),
  };
}
