import { locationMatches, requestLabel, townById, type Town } from "../core/towns";
import { TOWN_CENTRES } from "../core/town-centres";
import type { Forecast } from "../core/decide";

export type Model = "ecmwf" | "gfs";
export type NativeRequest = { method: "GET"; endpoint: "/forecast" | "/query"; payload: Record<string, string> };
export type ValidatedForecast = Forecast & { model?: Model; issuedAt?: string; targetDate?: string; approximate?: boolean };
export type Centre = { lat: number; lon: number };
export const FORECAST_INTENT = "WEATHER_FORECAST_GENERAL";
export const MAX_MODEL_AGE_MS = 30 * 60 * 60 * 1000;
const record = (v: unknown): Record<string, unknown> | undefined => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : undefined;

export function lagosDate(now: Date): string {
  return new Date(now.getTime() + 3_600_000).toISOString().slice(0, 10);
}
export function tomorrowLagos(now: Date): string {
  return lagosDate(new Date(now.getTime() + 86_400_000));
}
export function lagosWindow(date: string): { start: string; end: string } {
  const start = new Date(`${date}T00:00:00+01:00`);
  if (!Number.isFinite(start.getTime()) || lagosDate(start) !== date) throw new Error("Invalid target date");
  return { start: start.toISOString(), end: new Date(start.getTime() + 86_400_000).toISOString() };
}

export function forecastRequest(model: Model, town: Town, centre?: Centre): NativeRequest {
  const known = townById(town.id);
  if (!known || known.name !== town.name || known.state !== town.state) throw new Error("Unknown town");
  if (model === "ecmwf") return { method: "GET", endpoint: "/forecast", payload: {
    location: requestLabel(known), when: "tomorrow", timezone: "Africa/Lagos", focus: "temperature",
  } };
  const fixed = TOWN_CENTRES[town.id];
  if (!centre || !fixed || centre.lat !== fixed.lat || centre.lon !== fixed.lon || !Number.isFinite(centre.lat) || !Number.isFinite(centre.lon) || centre.lat < 4 || centre.lat > 14 || centre.lon < 2 || centre.lon > 15) throw new Error("Missing Nigerian town centre");
  return { method: "GET", endpoint: "/query", payload: {
    lat: centre.lat.toFixed(1), lon: centre.lon.toFixed(1), output: "json", product: "civillight",
  } };
}

export function assertPrivateRequest(request: unknown, town: Town, centre?: Centre): asserts request is NativeRequest {
  const value = record(request);
  const model = value?.endpoint === "/forecast" ? "ecmwf" : "gfs";
  const expected = forecastRequest(model, town, centre);
  const same = (a: unknown, b: unknown): boolean => {
    const x = record(a), y = record(b);
    if (!x || !y) return a === b;
    return Object.keys(x).length === Object.keys(y).length && Object.keys(y).every(k => same(x[k], y[k]));
  };
  if (!same(request, expected)) throw new Error("Request contains unapproved location or fields");
}

// 7Timer civil weather words that mean rain falls that day.
export const GFS_RAIN = new Set(["lightrain", "oshower", "ishower", "rain", "rainsnow", "ts", "tsrain"]);
// MET Norway gives no rain chance for Nigeria, but it gives the day's total. 1 mm or more is a rain day;
// a published chance of 60% or more also counts. Null when neither is complete.
export const RAIN_DAY_MM = 1, RAIN_CHANCE_PCT = 60;
function ecmwfRain(result: Record<string, unknown>): boolean | null {
  const p = record(result.precipitation);
  const pct = result.precipitation_probability_pct;
  if (typeof pct === "number" && Number.isFinite(pct) && pct >= RAIN_CHANCE_PCT) return true;
  const mm = p?.complete === true ? p.amount_mm : undefined;
  if (typeof mm === "number" && Number.isFinite(mm) && mm >= 0) return mm >= RAIN_DAY_MM;
  return typeof pct === "number" && Number.isFinite(pct) ? false : null;
}

export function validateForecast(input: {
  model: Model; town: Town; centre?: Centre; request: unknown; status: number; body: unknown; purchasedAt: Date;
}): ValidatedForecast {
  const fail = (reason: "no_answer" | "error" | "raw_shape" | "wrong_date" | "wrong_place" | "out_of_range" | "stale"): ValidatedForecast => ({ usable: false, reason });
  if (input.status !== 200) return fail("error");
  try { assertPrivateRequest(input.request, input.town, input.centre); } catch { return fail("wrong_place"); }
  const expected = forecastRequest(input.model, input.town, input.centre);
  if (record(input.request)?.endpoint !== expected.endpoint) return fail("raw_shape");
  const body = record(input.body);
  if (!body || body.result === null || body.result === undefined) return fail("no_answer");
  const result = record(body.result);
  if (!result || body.result_shape !== "raw") return fail("raw_shape");
  const targetDate = tomorrowLagos(input.purchasedAt);
  let max: unknown, min: unknown, issued: unknown, rain: boolean | null = null;
  if (input.model === "ecmwf") {
    if (!locationMatches(input.town, result.location)) return fail("wrong_place");
    const window = lagosWindow(targetDate);
    const coverage = record(result.coverage);
    if (result.timezone !== "Africa/Lagos" || Date.parse(String(result.window_start)) !== Date.parse(window.start) || Date.parse(String(result.window_end)) !== Date.parse(window.end) || coverage?.complete !== true) return fail("wrong_date");
    if (result.source !== "MET Norway locationforecast") return fail("raw_shape");
    max = result.temp_max_c;
    min = result.temp_min_c;
    rain = ecmwfRain(result);
    issued = result.model_updated_at;
  } else {
    if (result.product !== "civillight" || !Array.isArray(result.dataseries)) return fail("raw_shape");
    const days = result.dataseries.map(record).filter(d => String(d?.date) === targetDate.replaceAll("-", ""));
    if (days.length !== 1) return fail("wrong_date");
    max = record(days[0]?.temp2m)?.max;
    min = record(days[0]?.temp2m)?.min;
    const weather = days[0]?.weather;
    rain = typeof weather === "string" ? GFS_RAIN.has(weather) : null;
    const init = String(result.init);
    if (!/^\d{10}$/.test(init)) return fail("stale");
    issued = `${init.slice(0,4)}-${init.slice(4,6)}-${init.slice(6,8)}T${init.slice(8,10)}:00:00Z`;
  }
  if (typeof max !== "number" || !Number.isFinite(max) || max < -30 || max > 60) return fail("out_of_range");
  const issuedMs = typeof issued === "string" ? Date.parse(issued) : NaN;
  const age = input.purchasedAt.getTime() - issuedMs;
  if (!Number.isFinite(age) || age < 0 || age > MAX_MODEL_AGE_MS) return fail("stale");
  // A missing or odd low leaves cold unknown; it never makes the heat forecast unusable.
  const minC = typeof min === "number" && Number.isFinite(min) && min >= -30 && min <= max ? min : null;
  return { usable: true, maxC: max, minC, rain, model: input.model, issuedAt: new Date(issuedMs).toISOString(), targetDate, approximate: input.model === "gfs" };
}
