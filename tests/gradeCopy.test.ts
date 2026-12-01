import { describe, expect, it } from "vitest";
import { gradeLine, houseScore } from "../src/core/gradeCopy";

describe("grade wording", () => {
  it("says what the day reached and whether Rexion was right", () => {
    expect(gradeLine("hit", 34.94)).toEqual({ right: true, text: "It reached 34.9 °C. The warning was right." });
    expect(gradeLine("false_alarm", 31)).toEqual({ right: false, text: "It only reached 31 °C. A false alarm." });
    expect(gradeLine("manual_check", 33)?.right).toBeNull();
    expect(gradeLine(null, 33)).toBeNull();
    expect(gradeLine("hit", null)).toBeNull();
  });
  it("scores one night per date and averages each model's miss", () => {
    const s = houseScore([
      { forecast_date: "2026-12-02", verdict: "hit", provider_errors: [{ family: "ecmwf", errorC: 0.9 }, { family: "gfs", errorC: 1.1 }] },
      { forecast_date: "2026-12-02", verdict: "false_alarm", provider_errors: [] },
      { forecast_date: "2026-12-01", verdict: "miss", provider_errors: [{ family: "ecmwf", errorC: -2.1 }] },
      { forecast_date: "2026-11-30", verdict: "manual_check", provider_errors: [{ family: "gfs", errorC: -0.5 }] },
      { forecast_date: "2026-11-29", verdict: null },
    ])!;
    expect(s.nights).toBe(2);
    expect(s.right).toBe(1);
    expect(s.models).toEqual([{ family: "ecmwf", days: 2, offC: 1.5 }, { family: "gfs", days: 2, offC: 0.8 }]);
    expect(houseScore([{ forecast_date: "2026-12-02", verdict: null }])).toBeNull();
  });
});
