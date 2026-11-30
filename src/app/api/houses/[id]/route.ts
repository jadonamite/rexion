import { databaseUrl } from "../../../../config";
import { editTokenFromRequest, HouseBudgetConflictError, HouseValidationError, readHouseSettingsRequest, validHouseId } from "../../../../core/houses";
import { makeDatabase } from "../../../../db/queries";

export const runtime = "nodejs";
type Context = {params:Promise<{id:string}>};
const unauthorized = () => Response.json({error:"Unauthorized"},{status:401,headers:{"Cache-Control":"no-store"}});
export async function GET(request:Request,context:Context) {
  const {id}=await context.params;const token=editTokenFromRequest(request);
  if(!token || !validHouseId(id)) return unauthorized();
  try {
    const settings=await makeDatabase(databaseUrl()).houseSettingsForToken(id,token);
    if(!settings) return unauthorized();
    const {operatorId,...publicSettings}=settings;
    return Response.json(publicSettings,{headers:{"Cache-Control":"no-store"}});
  } catch {return Response.json({error:"House settings are unavailable."},{status:503});}
}
export async function PATCH(request:Request,context:Context) {
  const {id}=await context.params;const token=editTokenFromRequest(request);
  if(!token || !validHouseId(id)) return unauthorized();
  try {
    const db=makeDatabase(databaseUrl());
    if(!await db.houseSettingsForToken(id,token)) return unauthorized();
    const input=await readHouseSettingsRequest(request);
    if(!await db.updateHouse(id,token,input)) return unauthorized();
    return Response.json({id},{headers:{"Cache-Control":"no-store"}});
  } catch(error) {
    if(error instanceof HouseValidationError) return Response.json({error:error.message},{status:400});
    if(error instanceof HouseBudgetConflictError) return Response.json({error:error.message},{status:409});
    return Response.json({error:"House settings could not be saved."},{status:503});
  }
}
