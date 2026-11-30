import { expect, test } from "vitest";
import { TOWNS } from "../src/core/towns";
import { TOWN_CENTRES } from "../src/core/town-centres";
import { assertPrivateRequest, forecastRequest } from "../src/telegraph/intents";

test("every town and model emits only approved fields with rounded fixed centres", () => {
  for (const town of TOWNS) for (const model of ["ecmwf","gfs"] as const) {
    const request = forecastRequest(model,town,TOWN_CENTRES[town.id]);
    expect(() => assertPrivateRequest(request,town,TOWN_CENTRES[town.id])).not.toThrow();
    if(model === "gfs") {
      expect(request.payload.lat).toMatch(/^\d+\.\d$/);
      expect(request.payload.lon).toMatch(/^\d+\.\d$/);
    }
    expect(() => assertPrivateRequest({ ...request,phone:"08012345678" },town,TOWN_CENTRES[town.id])).toThrow();
    expect(() => assertPrivateRequest({ ...request,payload:{ ...request.payload,operator:"Private name" } },town,TOWN_CENTRES[town.id])).toThrow();
  }
});
test("caller cannot supply another rounded point or inject a town label", () => {
  expect(() => forecastRequest("gfs",TOWNS[0],{lat:8,lon:8})).toThrow();
  expect(() => forecastRequest("ecmwf",{ ...TOWNS[0], name:"Farm, 6.51234, 3.4234" })).toThrow();
});
