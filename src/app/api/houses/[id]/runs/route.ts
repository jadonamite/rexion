import { databaseUrl } from "../../../../../config";
import { editTokenFromRequest, validHouseId } from "../../../../../core/houses";
import { makeDatabase } from "../../../../../db/queries";

export const runtime = "nodejs";
const unauthorized = () => Response.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
// Run history for one house, newest first, with each run's card link and grade.
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params; const token = editTokenFromRequest(request);
  if (!token || !validHouseId(id)) return unauthorized();
  try {
    const db = makeDatabase(databaseUrl());
    if (!(await db.houseSettingsForToken(id, token))) return unauthorized();
    return Response.json({ runs: await db.houseRuns(id) }, { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ error: "Run history is unavailable." }, { status: 503 }); }
}
