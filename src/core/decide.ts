// Turns two forecast purchases into a run result. Only two usable, agreeing,
// below-threshold forecasts can produce "quiet".

export type Reason =
  | "ok"
  | "stale"
  | "no_answer"
  | "wrong_place"
  | "wrong_date"
  | "raw_shape"
  | "out_of_range"
  | "error"
  | "cap_reached";

// minC and rain are null when a forecast does not say; heat never depends on them.
export type Forecast = { usable: true; maxC: number; minC?: number | null; rain?: boolean | null } | { usable: false; reason: Exclude<Reason, "ok"> };

export type Result = "quiet" | "heat_job" | "check_disagree" | "check_no_forecast" | "check_cap";

export type Decision = { result: Result; showTasks: boolean; gapC: number | null };

export function decide(thresholdC: number, marginC: number, a: Forecast, b: Forecast): Decision {
  const fs = [a, b];
  if (fs.some((f) => !f.usable && f.reason === "cap_reached")) {
    return { result: "check_cap", showTasks: false, gapC: null };
  }
  if (!a.usable || !b.usable) {
    return { result: "check_no_forecast", showTasks: false, gapC: null };
  }
  if (
    !Number.isFinite(thresholdC) ||
    !Number.isFinite(marginC) ||
    marginC < 0 ||
    !Number.isFinite(a.maxC) ||
    !Number.isFinite(b.maxC)
  ) {
    return { result: "check_no_forecast", showTasks: false, gapC: null };
  }
  const gapC = Math.abs(a.maxC - b.maxC);
  const crosses = a.maxC >= thresholdC || b.maxC >= thresholdC;
  if (gapC > marginC) return { result: "check_disagree", showTasks: crosses, gapC };
  if (crosses) return { result: "heat_job", showTasks: true, gapC };
  return { result: "quiet", showTasks: false, gapC };
}

// Rain and cold warnings. "both" when both forecasts say it, "one" when only one does.
export type Agreement = "both" | "one";
export type Conditions = { rain?: Agreement; cold?: Agreement };
export type JobWhen = "heat" | "rain" | "cold";
export type Watch = { rainOn?: boolean; coldBelowC?: number | null };

export function decideConditions(watch: Watch, a: Forecast, b: Forecast): Conditions {
  const usable = [a, b].filter((f): f is Extract<Forecast, { usable: true }> => f.usable);
  const agree = (n: number): Agreement | undefined => (n >= 2 ? "both" : n === 1 ? "one" : undefined);
  const out: Conditions = {};
  if (watch.rainOn) { const r = agree(usable.filter((f) => f.rain === true).length); if (r) out.rain = r; }
  const cold = watch.coldBelowC;
  if (typeof cold === "number" && Number.isFinite(cold)) {
    const c = agree(usable.filter((f) => typeof f.minC === "number" && Number.isFinite(f.minC) && f.minC <= cold).length);
    if (c) out.cold = c;
  }
  return out;
}

// Which kinds of job a card shows: heat when the heat decision shows tasks, rain and cold when they fired.
export function firedKinds(showTasks: boolean, conditions: Conditions | null | undefined): Set<JobWhen> {
  const kinds = new Set<JobWhen>();
  if (showTasks) kinds.add("heat");
  if (conditions?.rain) kinds.add("rain");
  if (conditions?.cold) kinds.add("cold");
  return kinds;
}
export const jobWhen = (metadata: { when?: unknown } | null | undefined): JobWhen =>
  metadata?.when === "rain" || metadata?.when === "cold" ? metadata.when : "heat";
export const anyCondition = (conditions: Conditions | null | undefined) => Boolean(conditions?.rain || conditions?.cold);
