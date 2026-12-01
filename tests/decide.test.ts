import { describe, expect, it } from "vitest";
import { decide, decideConditions, firedKinds, jobWhen, type Forecast } from "../src/core/decide";

const ok = (maxC: number): Forecast => ({ usable: true, maxC });
const bad = (reason: Extract<Forecast, { usable: false }>["reason"]): Forecast => ({ usable: false, reason });

describe("decide", () => {
  it("issues a heat job when both agree above the threshold", () => {
    expect(decide(34, 3, ok(36), ok(35.5))).toMatchObject({ result: "heat_job", showTasks: true });
  });

  it("issues a heat job when one crosses and they agree", () => {
    expect(decide(34, 3, ok(34), ok(32.5)).result).toBe("heat_job");
  });

  it("stays quiet only when both are usable, agree and are below", () => {
    expect(decide(34, 3, ok(31), ok(32)).result).toBe("quiet");
  });

  it("flags disagreement beyond the margin and keeps tasks if either crosses", () => {
    expect(decide(34, 3, ok(30), ok(35))).toMatchObject({ result: "check_disagree", showTasks: true, gapC: 5 });
    expect(decide(34, 3, ok(25), ok(30))).toMatchObject({ result: "check_disagree", showTasks: false });
  });

  it("never returns quiet when any forecast is unusable", () => {
    const reasons = ["no_answer", "wrong_place", "wrong_date", "raw_shape", "out_of_range", "error"] as const;
    for (const r of reasons) {
      expect(decide(34, 3, ok(20), bad(r)).result).toBe("check_no_forecast");
      expect(decide(34, 3, bad(r), ok(20)).result).toBe("check_no_forecast");
      expect(decide(34, 3, bad(r), bad(r)).result).toBe("check_no_forecast");
    }
  });

  it("reports the cap ahead of other failures", () => {
    expect(decide(34, 3, ok(20), bad("cap_reached")).result).toBe("check_cap");
    expect(decide(34, 3, bad("error"), bad("cap_reached")).result).toBe("check_cap");
  });

  it("requires finite forecasts and valid decision settings before allowing quiet", () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(decide(34, 3, ok(value), ok(20)).result).toBe("check_no_forecast");
      expect(decide(34, 3, ok(20), ok(value)).result).toBe("check_no_forecast");
    }
    expect(decide(Number.NaN, 3, ok(20), ok(21)).result).toBe("check_no_forecast");
    expect(decide(34, Number.NaN, ok(20), ok(21)).result).toBe("check_no_forecast");
    expect(decide(34, -1, ok(20), ok(21)).result).toBe("check_no_forecast");
  });

  it("returns quiet for no combination containing a failure (exhaustive)", () => {
    const values: Forecast[] = [ok(10), ok(33.9), ok(34), ok(50), bad("error"), bad("wrong_date"), bad("cap_reached")];
    for (const a of values)
      for (const b of values) {
        const d = decide(34, 3, a, b);
        if (d.result === "quiet") {
          expect(a.usable && b.usable).toBe(true);
        }
      }
  });
});

describe("rain and cold", () => {
  const f = (maxC: number, minC: number | null, rain: boolean | null): Forecast => ({ usable: true, maxC, minC, rain });
  const watch = { rainOn: true, coldBelowC: 18 };
  it("says both when both forecasts agree, one when only one does", () => {
    expect(decideConditions(watch, f(30, 17, true), f(31, 16, true))).toEqual({ rain: "both", cold: "both" });
    expect(decideConditions(watch, f(30, 20, true), f(31, 17.9, false))).toEqual({ rain: "one", cold: "one" });
    expect(decideConditions(watch, f(30, 18, null), f(31, 22, null))).toEqual({ cold: "one" });
  });
  it("stays silent when the farm did not ask, or nothing fires", () => {
    expect(decideConditions({}, f(30, 10, true), f(31, 10, true))).toEqual({});
    expect(decideConditions({ rainOn: false, coldBelowC: null }, f(30, 10, true), f(31, 10, true))).toEqual({});
    expect(decideConditions(watch, f(30, 20, false), f(31, 21, false))).toEqual({});
  });
  it("uses the forecast that came back when the other failed", () => {
    expect(decideConditions(watch, bad("error"), f(31, 15, true))).toEqual({ rain: "one", cold: "one" });
    expect(decideConditions(watch, bad("error"), bad("cap_reached"))).toEqual({});
  });
  it("shows a job only when its warning fired; old jobs are heat jobs", () => {
    expect([...firedKinds(true, {})]).toEqual(["heat"]);
    expect([...firedKinds(false, { rain: "one" })]).toEqual(["rain"]);
    expect([...firedKinds(true, { rain: "both", cold: "one" })]).toEqual(["heat", "rain", "cold"]);
    expect(jobWhen(undefined)).toBe("heat");
    expect(jobWhen({ when: "cold" })).toBe("cold");
    expect(jobWhen({ when: "snow" })).toBe("heat");
  });
});
