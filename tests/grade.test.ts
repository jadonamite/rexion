import { expect, test } from "vitest";
import { gradeRun, providerRecord } from "../src/core/grade";

const forecasts = [
  { purchaseId: "a", family: "ecmwf", minerSlug: "zk-sky-forecast2", maxC: 35.2 },
  { purchaseId: "b", family: "gfs", minerSlug: "wxf-7timer", maxC: 33 },
];

test.each([
  ["heat_job", true, 35, "hit"],
  ["heat_job", true, 33.9, "false_alarm"],
  ["quiet", false, 34, "miss"],
  ["quiet", false, 33.9, "correct_quiet"],
  ["check_disagree", true, 36, "hit"],
  ["check_disagree", false, 36, "manual_check"],
  ["check_no_forecast", false, 36, "manual_check"],
  ["check_cap", false, 20, "manual_check"],
] as const)("%s with tasks=%s and observed %s °C grades %s", (result, showTasks, observed, verdict) => {
  expect(gradeRun({ result, showTasks, thresholdC: 34, observedMaxC: observed, forecasts }).verdict).toBe(verdict);
});

test("the threshold itself counts as hot, matching the decision rule", () => {
  expect(gradeRun({ result: "quiet", showTasks: false, thresholdC: 34, observedMaxC: 34, forecasts: [] }).hot).toBe(true);
});

test("provider errors are signed, rounded and skip unusable forecasts", () => {
  const g = gradeRun({ result: "check_no_forecast", showTasks: false, thresholdC: 34, observedMaxC: 34, forecasts: [...forecasts, { purchaseId: "c", family: "gfs", minerSlug: "x", maxC: null }] });
  expect(g.providerErrors).toEqual([
    { purchaseId: "a", family: "ecmwf", minerSlug: "zk-sky-forecast2", forecastC: 35.2, observedC: 34, errorC: 1.2 },
    { purchaseId: "b", family: "gfs", minerSlug: "wxf-7timer", forecastC: 33, observedC: 34, errorC: -1 },
  ]);
});

test("missing observation or threshold refuses to grade", () => {
  expect(() => gradeRun({ result: "quiet", showTasks: false, thresholdC: 34, observedMaxC: NaN, forecasts })).toThrow();
});

test("provider record is recomputable by hand", () => {
  const days = [36, 31, 34].flatMap(observed => gradeRun({ result: "heat_job", showTasks: true, thresholdC: 34, observedMaxC: observed, forecasts }).providerErrors);
  // ECMWF 35.2 vs 36/31/34: errors -0.8, 4.2, 1.2 -> mean 2.07, 2 within 3 °C.
  // GFS 33 vs 36/31/34: errors -3, 2, -1 -> mean 2, 3 within 3 °C.
  expect(providerRecord(days, 3)).toEqual([
    { family: "ecmwf", minerSlug: "zk-sky-forecast2", days: 3, meanAbsErrorC: 2.1, withinMarginDays: 2 },
    { family: "gfs", minerSlug: "wxf-7timer", days: 3, meanAbsErrorC: 2, withinMarginDays: 3 },
  ]);
});
