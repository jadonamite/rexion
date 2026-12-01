import { describe, expect, test } from "vitest";
import sky from "./fixtures/live/zk-sky-native.json";
import timer from "./fixtures/live/7timer-native.json";
import rolling from "./fixtures/live/forecast-kano-weathertop-v3.json";
import { forecastRequest, tomorrowLagos, validateForecast, type Model } from "../src/telegraph/intents";
import { TOWNS, locationMatches } from "../src/core/towns";
import { TOWN_CENTRES } from "../src/core/town-centres";
const town = TOWNS.find(t => t.id === "kano")!;
const centre = TOWN_CENTRES.kano;
const now = new Date("2026-11-18T13:15:00Z");
const check = (model: Model, fixture: typeof sky | typeof timer | typeof rolling) => validateForecast({ model,town,centre,request:forecastRequest(model,town,centre),status:fixture.status,body:fixture.body,purchasedAt:now });
describe("native forecast proof", () => {
  test("uses the Lagos day across UTC midnight and year boundaries", () => {
    expect(tomorrowLagos(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-02");
  });
  test("accepts recorded independent model responses", () => {
    expect(check("ecmwf",sky)).toMatchObject({ usable:true,maxC:33.1,targetDate:"2026-11-19",model:"ecmwf" });
    expect(check("gfs",timer)).toMatchObject({ usable:true,maxC:34,approximate:true,issuedAt:"2026-11-18T06:00:00.000Z" });
  });
  test("reads the night low and rain from both models", () => {
    expect(check("ecmwf",sky)).toMatchObject({ minC:19.8,rain:false });
    expect(check("gfs",timer)).toMatchObject({ minC:18,rain:false });
    const wet = structuredClone(sky); wet.body.result.precipitation.amount_mm = 4.5;
    expect(check("ecmwf",wet)).toMatchObject({ usable:true,rain:true });
    const chance = structuredClone(sky); (chance.body.result as Record<string,unknown>).precipitation_probability_pct = 70;
    expect(check("ecmwf",chance)).toMatchObject({ rain:true });
    const partial = structuredClone(sky); partial.body.result.precipitation.complete = false;
    expect(check("ecmwf",partial)).toMatchObject({ usable:true,rain:null });
    const storm = structuredClone(timer); storm.body.result.dataseries[1].weather = "ts";
    expect(check("gfs",storm)).toMatchObject({ rain:true });
  });
  test("an odd night low leaves cold unknown and keeps the heat forecast", () => {
    const f = structuredClone(sky); (f.body.result as Record<string,unknown>).temp_min_c = "cold";
    expect(check("ecmwf",f)).toMatchObject({ usable:true,maxC:33.1,minC:null });
    const g = structuredClone(timer); g.body.result.dataseries[1].temp2m.min = 99;
    expect(check("gfs",g)).toMatchObject({ usable:true,minC:null });
  });
  test("rolling intent summary is not proof of tomorrow", () => {
    expect(check("ecmwf",rolling).usable).toBe(false);
  });
  test.each(["wrong-place","invalid-window","incomplete","stale","future","nonfinite","wrong-source"])("rejects %s", kind => {
    const f = structuredClone(sky);
    const r = f.body.result;
    if(kind === "wrong-place") r.location = "Kano, Ghana";
    if(kind === "invalid-window") r.window_start = "garbage";
    if(kind === "incomplete") r.coverage.complete = false;
    if(kind === "stale") r.model_updated_at = "2026-11-17T00:00:00Z";
    if(kind === "future") r.model_updated_at = "2026-11-18T14:00:00Z";
    if(kind === "nonfinite") r.temp_max_c = NaN;
    if(kind === "wrong-source") r.source = "NOAA GFS";
    expect(check("ecmwf",f).usable).toBe(false);
  });
  test("rejects a GFS result bound to the ECMWF request", () => {
    expect(validateForecast({ model:"gfs",town,centre,request:sky.requestBody,status:200,body:timer.body,purchasedAt:now }).usable).toBe(false);
  });
  test("rejects wrong GFS date and invalid run date", () => {
    const f = structuredClone(timer); f.body.result.dataseries = [];
    expect(check("gfs",f)).toMatchObject({ usable:false,reason:"wrong_date" });
    f.body.result = structuredClone(timer.body.result); f.body.result.init = "2026131806";
    expect(check("gfs",f)).toMatchObject({ usable:false,reason:"stale" });
  });
  test("town match requires an exact approved suffix", () => {
    expect(locationMatches(town,"Kano, Kano, Nigeria")).toBe(true);
    expect(locationMatches(town,"Kano, India")).toBe(false);
    expect(locationMatches(town,"Kanopolis")).toBe(false);
    expect(locationMatches(town,"Kano, Niger")).toBe(false);
  });
});
