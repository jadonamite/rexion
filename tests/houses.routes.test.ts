import { expect, test, vi } from "vitest";
import { GET, PATCH } from "../src/app/api/houses/[id]/route";
import { POST } from "../src/app/api/houses/route";
import { HouseBudgetConflictError } from "../src/core/houses";
const mocks=vi.hoisted(()=>({read:vi.fn(),update:vi.fn(),create:vi.fn()}));
vi.mock("../src/db/queries",()=>({makeDatabase:()=>({houseSettingsForToken:mocks.read,updateHouse:mocks.update,createHouse:mocks.create})}));
const id="00000000-0000-4000-8000-000000000000";
const context={params:Promise.resolve({id})};
const request=(method:string,body?:string)=>new Request("http://localhost/api/houses/"+id,{method,headers:{authorization:`Bearer ${"a".repeat(48)}`,"content-type":"application/json"},...(body?{body}:{})});
test("settings endpoints require a bearer capability before reading private data",async()=>{
 mocks.read.mockClear();
 expect((await GET(new Request("http://localhost"),context)).status).toBe(401);
 expect((await PATCH(new Request("http://localhost",{method:"PATCH"}),context)).status).toBe(401);
 expect(mocks.read).not.toHaveBeenCalled();
});
test("GET never returns operator identity and prevents caching",async()=>{
 process.env.DATABASE_URL="postgresql://unused.invalid/test";
 mocks.read.mockResolvedValue({id,operatorId:"private-owner",town:"kano"});
 const response=await GET(request("GET"),context);
 expect(response.headers.get("cache-control")).toBe("no-store");
 expect(await response.json()).toEqual({id,town:"kano"});
});
test("PATCH rejects wrong capability before parsing or mutating input",async()=>{
 mocks.read.mockResolvedValue(null);mocks.update.mockClear();
 expect((await PATCH(request("PATCH","{"),context)).status).toBe(401);
 expect(mocks.update).not.toHaveBeenCalled();
});
test("budget conflict is reviewable without database diagnostics",async()=>{
 mocks.read.mockResolvedValue({id});mocks.update.mockRejectedValue(new HouseBudgetConflictError("Caps are below current spending."));
 const response=await PATCH(request("PATCH","{}"),context);
 expect(response.status).toBe(409);expect(await response.json()).toEqual({error:"Caps are below current spending."});
});
test("malformed registration never reaches a write",async()=>{
 mocks.create.mockClear();
 const response=await POST(request("POST","{"));
 expect(response.status).toBe(400);expect(mocks.create).not.toHaveBeenCalled();
});
