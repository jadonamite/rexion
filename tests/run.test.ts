import { expect, test, vi } from "vitest";
import sky from "./fixtures/live/zk-sky-native.json";
import timer from "./fixtures/live/7timer-native.json";
import cases from "./fixtures/failures/cases.json";
import { runHouse, type House, type RunStore } from "../src/core/run";
import { assertPrivateRequest } from "../src/telegraph/intents";
import { townById } from "../src/core/towns";
import { TOWN_CENTRES } from "../src/core/town-centres";
import type { AskResult } from "../src/telegraph/client";
const house:House={id:"house",operatorId:"operator",town:"kano",thresholdC:34,marginC:3,leadHours:2,tasks:[{label:"Prepare water",deadlineLocal:"08:00",position:0}]};
const miners=[{id:"73156",slug:"zk-sky-forecast2",family:"ecmwf" as const,score:.8,price:10000n},{id:"35006",slug:"wxf-7timer",family:"gfs" as const,score:.9,price:10000n}];
function setup(kind="normal") {
  const logged:unknown[]=[];
  const store:RunStore={ createRun:vi.fn(async()=>"run"),reserve:vi.fn(async()=>kind==="cap"?null:"reservation"),settle:vi.fn(async()=>{}),release:vi.fn(async()=>{}),startPurchase:vi.fn(async p=>{logged.push(p.request);return "purchase";}),finishPurchase:vi.fn(async()=>{}),completeRun:vi.fn(async()=>{}),failRun:vi.fn(async()=>{}) };
  const buy=vi.fn(async (miner:typeof miners[number],_request?:unknown,_max?:bigint):Promise<AskResult>=>{
    expect(logged.length).toBeGreaterThan(0);
    const response=structuredClone(miner.family==="ecmwf"?sky:timer) as AskResult;
    if(miner.family==="ecmwf") {
      const body=response.body as typeof sky.body;
      if(kind==="no_answer") body.result=null as unknown as typeof body.result;
      if(kind==="wrong_place") body.result.location="Lagos";
      if(kind==="wrong_date") body.result.window_start="2026-11-17T23:00:00Z";
      if(kind==="raw_shape") body.result_shape="intent";
      if(kind==="error") throw new Error("network failed after payment");
      if(kind==="disagreement") body.result.temp_max_c=40;
    }
    return response;
  });
  const deps={store,buy,miners:async()=>miners,maxPerCall:10000n,now:()=>new Date("2026-11-18T13:15:00Z")};
  return {store,deps,buy,logged};
}
test.each(cases)("failure $kind produces $expected",async c=>{
  const {deps}=setup(c.kind); const result=await runHouse(house,deps);
  expect(result.result).toBe(c.expected); expect(result.result).not.toBe("quiet");
});
test("buys two independent models and logs only town-level requests",async()=>{
  const {deps,buy,logged}=setup(); const result=await runHouse(house,deps);
  expect(result.result).toBe("heat_job"); expect(buy).toHaveBeenCalledTimes(2);
  for(const request of logged) expect(()=>assertPrivateRequest(request,townById("kano")!,TOWN_CENTRES.kano)).not.toThrow();
});
test("quiet has no card and no more than two purchases",async()=>{
  const {deps,buy}=setup(); const result=await runHouse({...house,thresholdC:36},deps);
  expect(result.result).toBe("quiet");expect(result.cardToken).toBeNull();expect(buy).toHaveBeenCalledTimes(2);
});
test("uncertain payment keeps reservation and has no fallback",async()=>{
  const {deps,store,buy}=setup("error"); await runHouse(house,deps);
  expect(store.release).not.toHaveBeenCalled();expect(store.completeRun).not.toHaveBeenCalled();expect(store.failRun).toHaveBeenCalledWith("run","payment_unconfirmed");expect(buy).toHaveBeenCalledTimes(1);
});
test("missing or insufficient task deadlines fail before buying",async()=>{
  const {deps,store,buy}=setup(); const result=await runHouse({...house,tasks:[]},deps);
  expect(result.result).toBe("check_no_forecast");expect(buy).not.toHaveBeenCalled();expect(store.failRun).toHaveBeenCalledWith("run","insufficient_lead_time");
});
test("failure storing request prevents payment",async()=>{
  const {deps,buy,store}=setup();store.startPurchase=vi.fn(async()=>{throw new Error("db down");});
  expect((await runHouse(house,deps)).result).toBe("check_no_forecast");expect(buy).not.toHaveBeenCalled();
});
test("completion failure leaves incomplete manual-check run",async()=>{
  const {deps,store}=setup();store.completeRun=vi.fn(async()=>{throw new Error("db down");});
  expect((await runHouse(house,deps)).result).toBe("check_no_forecast");expect(store.failRun).toHaveBeenCalledWith("run","run_failed");
});

test("native envelopes exactly match the paid fixtures",async()=>{
  const {deps,logged}=setup();await runHouse(house,deps);
  expect(logged).toEqual([sky.requestBody,timer.requestBody]);
});

test("proven prepayment refusal releases reservation and tries next candidate",async()=>{
  const {deps,store}=setup();
  deps.miners=async()=>[...miners,{...miners[0],id:"backup"}];
  let refused=false;
  const original=deps.buy;
  deps.buy=vi.fn(async m=>{
    if(m.family==="ecmwf" && !refused) {refused=true;return {status:402,receipt:null,body:null,requestBody:{},minerId:m.id,rail:"escrow",refused:{reason:"price above cap"}};}
    return original(m);
  });
  expect((await runHouse(house,deps)).result).toBe("heat_job");
  expect(store.release).toHaveBeenCalledTimes(1);
  expect(deps.buy).toHaveBeenCalledTimes(3);
});
test("each buy reserves the miner's listed price and passes it as the payment limit",async()=>{
  const {deps,store,buy}=setup();
  const result=await runHouse(house,{...deps,maxPerCall:20000n});
  expect(result.result).toBe("heat_job");
  expect(vi.mocked(store.reserve).mock.calls).toEqual([["run",10000n],["run",10000n]]);
  expect(buy.mock.calls.map(c=>c[2])).toEqual([10000n,10000n]);
});

test("rain makes a card on a night that is not hot, and the decision carries it",async()=>{
  const {deps,store}=setup(); const result=await runHouse({...house,thresholdC:36,rainOn:true,coldBelowC:20},deps);
  expect(result.result).toBe("quiet"); expect(result.cardToken).toMatch(/^[a-f0-9]{48}$/);
  expect(vi.mocked(store.completeRun).mock.calls[0][1]).toMatchObject({ result:"quiet",showTasks:false,conditions:{ cold:"both" } });
});
test("a house without rain or cold settings runs as before",async()=>{
  const {deps,store}=setup(); await runHouse({...house,thresholdC:36},deps);
  expect(vi.mocked(store.completeRun).mock.calls[0][1]).toMatchObject({ result:"quiet",conditions:{} });
});
test("a job exactly on the lead-time boundary still runs when the nightly run starts late",async()=>{
  // 12 h lead, job at 09:00: setup allows it (21:00 + 12 h). The run starts at 21:04 Lagos.
  const {deps,buy,store}=setup();
  const late={...deps,now:()=>new Date("2026-11-18T20:04:00Z")};
  const boundary={...house,leadHours:12,tasks:[{label:"Prepare water",deadlineLocal:"09:00",position:0}]};
  await runHouse(boundary,late);
  expect(store.failRun).not.toHaveBeenCalledWith("run","insufficient_lead_time");expect(buy).toHaveBeenCalled();
});
test("a manual check more than an hour after the nightly slot is measured from when it starts",async()=>{
  const {deps,buy,store}=setup();
  const morning={...deps,now:()=>new Date("2026-11-18T22:30:00Z")};
  await runHouse({...house,leadHours:12,tasks:[{label:"Prepare water",deadlineLocal:"09:00",position:0}]},morning);
  expect(store.failRun).toHaveBeenCalledWith("run","insufficient_lead_time");expect(buy).not.toHaveBeenCalled();
});
