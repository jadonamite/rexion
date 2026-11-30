import { expect, test } from "vitest";
import { rankMiners, withFreeFallthrough } from "../src/telegraph/miners";
const row = (id:string,slug:string,score:number) => ({ id,slug,activation_status:"active",supported_intents:["WEATHER_FORECAST_GENERAL"],min_price_usdc:10000,scores:[{intent_id:"WEATHER_FORECAST_GENERAL",score,epoch_id:5}] });
test("ranks only verified active originating-model families", () => {
  const ranked = rankMiners([row("1","zk-sky-forecast2",.8),row("2","wxf-7timer",.9),row("3","unknown",1),{...row("4","wxf-7timer",1),activation_status:"inactive"}]);
  expect(ranked.map(m => [m.id,m.family])).toEqual([["2","gfs"],["1","ecmwf"]]);
});
test("falls through only a free 422, stops when a receipt exists", async () => {
  const candidates = rankMiners([row("1","wxf-7timer",.9),row("2","wxf-7timer",.8)]);
  const calls:string[]=[];
  const result = await withFreeFallthrough(candidates,"gfs",async m => {calls.push(m.id);return {status:m.id === "1"?422:200,receipt:null};});
  expect(calls).toEqual(["1","2"]); expect(result?.miner.id).toBe("2");
  calls.length=0;
  await withFreeFallthrough(candidates,"gfs",async m => {calls.push(m.id);return {status:422,receipt:{paid:true}};});
  expect(calls).toEqual(["1"]);
});
