import { clientHashSecret, databaseUrl } from "../../../config";
import { HouseThrottledError, HouseValidationError, clientAddress, readHouseSettingsRequest } from "../../../core/houses";
import { HouseAccessError, HouseNameTakenError, hashPin, readAccess } from "../../../core/access";
import { clientHash, makeDatabase } from "../../../db/queries";

export const runtime = "nodejs";
// Creates a house from its settings plus the name and 4-digit PIN used to open it later.
export async function POST(request: Request) {
  try {
    const input = await readHouseSettingsRequest(request);
    const { name: rawName, pin: rawPin, ...settings } = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
    const access = readAccess({ name: rawName, pin: rawPin });
    const result = await makeDatabase(databaseUrl()).createHouse(settings, clientHash(clientHashSecret(), clientAddress(request)), { name: access.name, slug: access.slug, pinHash: hashPin(access.pin) });
    return Response.json({ ...result, slug: access.slug, name: access.name }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof HouseValidationError || error instanceof HouseAccessError) return Response.json({ error: error.message }, { status: 400 });
    if (error instanceof HouseNameTakenError) return Response.json({ error: error.message }, { status: 409 });
    if (error instanceof HouseThrottledError) return Response.json({ error: error.message }, { status: 429, headers: { "Retry-After": "3600" } });
    return Response.json({ error: "House settings could not be saved." }, { status: 503 });
  }
}
