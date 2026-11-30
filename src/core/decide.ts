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

export type Forecast = { usable: true; maxC: number } | { usable: false; reason: Exclude<Reason, "ok"> };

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
