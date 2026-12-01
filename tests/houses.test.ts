import { expect, test } from "vitest";
import { parseHouseSettings, readHouseSettingsRequest, editTokenFromRequest } from "../src/core/houses";
const valid={town:"kano",houseType:"open_sided",thresholdC:34,marginC:3,leadHours:11,capRunUsdc:"20000",capDayUsdc:"40000",confirmed:true,tasks:[{label:"Prepare water",deadlineLocal:"08:00"}]};
test("daily 21:00 Lagos run meets exactly 11 hours of lead time for an 08:00 task",()=>{
 expect(parseHouseSettings(valid).leadHours).toBe(11);
 expect(()=>parseHouseSettings({...valid,leadHours:11.01})).toThrow(/too early/);
 expect(()=>parseHouseSettings({...valid,tasks:[{label:"Check",deadlineLocal:"00:00"}],leadHours:3})).not.toThrow();
 expect(()=>parseHouseSettings({...valid,tasks:[{label:"Check",deadlineLocal:"00:00"}],leadHours:3.01})).toThrow(/too early/);
});
test.each([
 {town:"private farm"},{houseType:"broiler"},{thresholdC:NaN},{thresholdC:Infinity},{marginC:-1},{leadHours:49},
 {capRunUsdc:"0"},{capRunUsdc:"0.01"},{capRunUsdc:-1},{capDayUsdc:"10000"},{capDayUsdc:"9223372036854775808"},
 {capDayUsdc:Number.MAX_SAFE_INTEGER+1},{confirmed:false},{tasks:[]},{tasks:[{label:"x",deadlineLocal:"24:00"}]},
 {tasks:[{label:"x",deadlineLocal:"08:00",operator:"private name"}]},{operatorId:"injected"},
])("rejects invalid settings %j",change=>expect(()=>parseHouseSettings({...valid,...change})).toThrow());
test("accepts whole-unit caps above JS number precision only as strings",()=>{
 expect(parseHouseSettings({...valid,capRunUsdc:20000}).capRunUsdc).toBe("20000");
 expect(parseHouseSettings({...valid,capDayUsdc:"9007199254740993"}).capDayUsdc).toBe("9007199254740993");
});
test("sorts an edited custom schedule without retaining supplied identifiers",()=>{
 const settings=parseHouseSettings({...valid,tasks:[{label:" Fans ",deadlineLocal:"10:00"},{label:"Water",deadlineLocal:"08:00"}]});
 expect(settings.tasks.map(({metadata,...task})=>task)).toEqual([{label:"Water",deadlineLocal:"08:00",position:0},{label:"Fans",deadlineLocal:"10:00",position:1}]);
});
test("request parser rejects malformed, oversized or non-JSON payloads",async()=>{
 await expect(readHouseSettingsRequest(new Request("http://localhost",{method:"POST",body:"{}"}))).rejects.toThrow(/JSON/);
 await expect(readHouseSettingsRequest(new Request("http://localhost",{method:"POST",headers:{"content-type":"application/json"},body:"{"}))).rejects.toThrow(/valid JSON/);
 await expect(readHouseSettingsRequest(new Request("http://localhost",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({label:"a".repeat(33000)})}))).rejects.toThrow(/too large/);
});
test("edit capability is read only from the authorization header",()=>{
 expect(editTokenFromRequest(new Request(`http://localhost?token=${"a".repeat(48)}`))).toBeNull();
 expect(editTokenFromRequest(new Request("http://localhost",{headers:{authorization:`Bearer ${"a".repeat(48)}`}}))).toBe("a".repeat(48));
});

test("source metadata is derived on the server and edited labels retain caveats",()=>{
 const parsed=parseHouseSettings({...valid,tasks:[{label:"My cooling check",deadlineLocal:"08:00",templateId:"misting",equipmentConfirmed:true}]});
 const metadata=parsed.tasks[0].metadata;
 expect(metadata.origin).toBe("farmer_edited");expect(metadata.condition).toMatch(/humidity and airflow/);
 expect(metadata.sources.map(s=>s.id)).toContain("aviagen_hot_weather_2016");expect(metadata.equipmentConfirmed).toBe(true);
 expect(()=>parseHouseSettings({...valid,tasks:[{label:"Mist",deadlineLocal:"08:00",templateId:"misting"}]})).toThrow(/equipment/);
 expect(()=>parseHouseSettings({...valid,tasks:[{label:"Fake",deadlineLocal:"08:00",templateId:"invented"}]})).toThrow(/template/);
 expect(()=>parseHouseSettings({...valid,houseType:"controlled",tasks:[{label:"Feed",deadlineLocal:"08:00",templateId:"feeding-plan"}]})).toThrow(/housing/);
 expect(()=>parseHouseSettings({...valid,tasks:[{label:"Water",deadlineLocal:"08:00",metadata:{origin:"template",condition:null}}]})).toThrow(/unsupported/);
 expect(parseHouseSettings(valid).tasks[0].metadata).toMatchObject({origin:"custom",sources:[]});
});
test("keeps a farm's own how-to for a job and rejects an oversized one",()=>{
 const settings=parseHouseSettings({...valid,tasks:[{label:"Water",deadlineLocal:"08:00",how:" Fill the two tanks from the borehole "}]});
 expect(settings.tasks[0].metadata.how).toBe("Fill the two tanks from the borehole");
 expect(parseHouseSettings(valid).tasks[0].metadata.how).toBeUndefined();
 expect(()=>parseHouseSettings({...valid,tasks:[{label:"Water",deadlineLocal:"08:00",how:"x".repeat(501)}]})).toThrow();
});

test("rain and cold jobs need their warning switched on",()=>{
 const old=parseHouseSettings(valid);
 expect(old).toMatchObject({rainOn:false,coldBelowC:null}); expect(old.tasks[0].metadata.when).toBeUndefined();
 const s=parseHouseSettings({...valid,rainOn:true,coldBelowC:18,tasks:[{label:"Cover the feed",deadlineLocal:"08:00",when:"rain"},{label:"Close the curtains",deadlineLocal:"09:00",when:"cold"},{label:"Water",deadlineLocal:"10:00",when:"heat"}]});
 expect(s.tasks.map(t=>t.metadata.when)).toEqual(["rain","cold",undefined]);
 expect(()=>parseHouseSettings({...valid,tasks:[{label:"Cover",deadlineLocal:"08:00",when:"rain"}]})).toThrow(/rain warnings/);
 expect(()=>parseHouseSettings({...valid,tasks:[{label:"Close",deadlineLocal:"08:00",when:"cold"}]})).toThrow(/cold night limit/);
 expect(()=>parseHouseSettings({...valid,tasks:[{label:"x",deadlineLocal:"08:00",when:"snow"}]})).toThrow();
 expect(()=>parseHouseSettings({...valid,rainOn:"yes"})).toThrow();
 expect(()=>parseHouseSettings({...valid,coldBelowC:41})).toThrow();
});
