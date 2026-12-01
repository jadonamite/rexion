import { databaseUrl } from "../../../../config";
import { validSlug } from "../../../../core/access";
import { makeDatabase } from "../../../../db/queries";

export const runtime = "nodejs";
// The display name for a house link, so the PIN screen can greet it. Nothing else is public.
export async function GET(_: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!validSlug(slug)) return Response.json({ error: "Not found" }, { status: 404 });
  try {
    const house = await makeDatabase(databaseUrl()).houseBySlug(slug);
    return house ? Response.json({ name: house.name }, { headers: { "Cache-Control": "no-store" } }) : Response.json({ error: "Not found" }, { status: 404 });
  } catch { return Response.json({ error: "Unavailable" }, { status: 503 }); }
}
