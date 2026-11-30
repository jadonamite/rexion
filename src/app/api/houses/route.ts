import { clientHashSecret, databaseUrl } from "../../../config";
import { HouseThrottledError, HouseValidationError, clientAddress, readHouseSettingsRequest } from "../../../core/houses";
import { clientHash, makeDatabase } from "../../../db/queries";

export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const input = await readHouseSettingsRequest(request);
    const result = await makeDatabase(databaseUrl()).createHouse(input, clientHash(clientHashSecret(), clientAddress(request)));
    return Response.json(result,{status:201,headers:{"Cache-Control":"no-store"}});
  } catch(error) {
    if(error instanceof HouseValidationError) return Response.json({error:error.message},{status:400});
    if(error instanceof HouseThrottledError) return Response.json({error:error.message},{status:429,headers:{"Retry-After":"3600"}});
    return Response.json({error:"House settings could not be saved."},{status:503});
  }
}
