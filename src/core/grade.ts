// Grades one finished run against the observed daily high for its town and date.
import type { Result } from "./decide";

export type Verdict = "hit" | "miss" | "false_alarm" | "correct_quiet" | "manual_check";
export type GradedForecast = { purchaseId: string; family: string; minerSlug: string; maxC: number | null };
export type ProviderError = { purchaseId: string; family: string; minerSlug: string; forecastC: number; observedC: number; errorC: number };
export type Grade = { verdict: Verdict; hot: boolean; providerErrors: ProviderError[] };

const round1 = (n: number) => Math.round(n * 10) / 10;

export function gradeRun(input: { result: Result; showTasks: boolean; thresholdC: number; observedMaxC: number; forecasts: GradedForecast[] }): Grade {
  const { result, showTasks, thresholdC, observedMaxC } = input;
  if (!Number.isFinite(thresholdC) || !Number.isFinite(observedMaxC)) throw new Error("Grade needs a threshold and an observed value");
  const hot = observedMaxC >= thresholdC;
  // A run that showed tasks was a warning; a quiet run was a promise of no work; anything else told the farmer to check.
  const verdict: Verdict = showTasks ? (hot ? "hit" : "false_alarm")
    : result === "quiet" ? (hot ? "miss" : "correct_quiet")
    : "manual_check";
  const providerErrors = input.forecasts.flatMap(f => f.maxC === null || !Number.isFinite(f.maxC) ? [] : [{
    purchaseId: f.purchaseId, family: f.family, minerSlug: f.minerSlug,
    forecastC: f.maxC, observedC: observedMaxC, errorC: round1(f.maxC - observedMaxC),
  }]);
  return { verdict, hot, providerErrors };
}

export type RecordRow = { family: string; minerSlug: string; days: number; meanAbsErrorC: number; withinMarginDays: number };
// Per-provider record: graded days, mean absolute error, and days within the disagreement margin.
export function providerRecord(errors: ProviderError[], marginC: number): RecordRow[] {
  const groups = new Map<string, ProviderError[]>();
  for (const e of errors) {
    const key = `${e.family}\u0000${e.minerSlug}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups.values()].map(list => ({
    family: list[0].family, minerSlug: list[0].minerSlug, days: list.length,
    meanAbsErrorC: round1(list.reduce((s, e) => s + Math.abs(e.errorC), 0) / list.length),
    withinMarginDays: list.filter(e => Math.abs(e.errorC) <= marginC).length,
  })).sort((a, b) => a.family.localeCompare(b.family) || a.minerSlug.localeCompare(b.minerSlug));
}
