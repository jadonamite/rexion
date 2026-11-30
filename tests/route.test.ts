import { expect, test, vi } from "vitest";
vi.mock("../src/db/queries",()=>({makeDatabase:vi.fn(()=>({houseForToken:async()=>null}))}));
import { POST } from "../src/app/api/houses/[id]/run/route";
test("unauthorized callers cannot start paid runs",async()=>{
  const response=await POST(new Request("http://localhost/api/houses/x/run",{method:"POST"}),{params:Promise.resolve({id:"x"})});
  expect(response.status).toBe(401);
});
test("valid-looking bearer for an unknown house remains unauthorized",async()=>{
  process.env.DATABASE_URL="postgresql://unused.invalid/test";
  const response=await POST(new Request("http://localhost/api/houses/x/run",{method:"POST",headers:{Authorization:`Bearer ${"a".repeat(48)}`}}),{params:Promise.resolve({id:"00000000-0000-4000-8000-000000000000"})});
  expect(response.status).toBe(401);
});
