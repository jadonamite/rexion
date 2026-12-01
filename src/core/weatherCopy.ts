// How rain and cold warnings read on the house page, the job card and phone messages.
import type { Conditions, JobWhen } from "./decide";

export type WeatherLine = { kind: "rain" | "cold"; title: string; line: string };

const t = (c: number) => (Math.round(c * 10) / 10).toString();

export function weatherLines(conditions: Conditions | null | undefined, coldBelowC: number | null | undefined): WeatherLine[] {
  const out: WeatherLine[] = [];
  if (conditions?.rain) out.push({ kind: "rain", title: "Rain tomorrow", line: conditions.rain === "both"
    ? "Both forecasts say rain. The rain jobs are ready."
    : "One forecast says rain and the other does not. The rain jobs are ready in case it comes." });
  if (conditions?.cold) {
    const below = typeof coldBelowC === "number" ? ` below ${t(coldBelowC)} °C` : "";
    out.push({ kind: "cold", title: "Cold night", line: conditions.cold === "both"
      ? `Both forecasts say the night drops${below}. The cold night jobs are ready.`
      : `One forecast says the night drops${below} and the other does not. The cold night jobs are ready in case.` });
  }
  return out;
}

// The short heading for a night when rain or cold fired but the heat did not.
export function weatherTitle(conditions: Conditions | null | undefined): string | null {
  if (conditions?.rain && conditions?.cold) return "Rain and a cold night";
  if (conditions?.rain) return "Rain tomorrow";
  if (conditions?.cold) return "Cold night ahead";
  return null;
}

export const WHEN_LABEL: Record<JobWhen, string> = { heat: "Hot day", rain: "Rain", cold: "Cold night" };
export const WHEN_BEFORE: Record<JobWhen, string> = { heat: "Before a hot day", rain: "Before rain", cold: "Before a cold night" };
// What counts as rain, in the farmer's words.
export const RAIN_RULE = "Rain means a forecast of 1 mm or more, or showers or storms.";
