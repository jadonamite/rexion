import { databaseUrl } from "../../../config";
import { providerRecord } from "../../../core/grade";
import { makeDatabase } from "../../../db/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Public provider record for Nigerian towns, with the error margin the decision rule uses.
export async function GET() {
  try {
    const errors = await makeDatabase(databaseUrl()).gradedErrors();
    return Response.json({ marginC: 3, providers: providerRecord(errors, 3) }, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch {
    return Response.json({ error: "Record unavailable." }, { status: 503 });
  }
}
