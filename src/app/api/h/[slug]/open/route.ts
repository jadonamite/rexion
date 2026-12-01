import { clientHashSecret, databaseUrl } from "../../../../../config";
import { validSlug } from "../../../../../core/access";
import { clientAddress } from "../../../../../core/houses";
import { clientHash, makeDatabase } from "../../../../../db/queries";

export const runtime = "nodejs";
// Opens a house with its PIN. Wrong PINs are counted per house and per device; past the limit it locks for a while.
export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const body = await request.json().catch(() => null) as { pin?: unknown } | null;
  const pin = typeof body?.pin === "string" ? body.pin : "";
  if (!validSlug(slug) || !/^\d{4}$/.test(pin)) return Response.json({ error: "Enter your 4-digit PIN." }, { status: 400 });
  try {
    const result = await makeDatabase(databaseUrl()).openHouse(slug, pin, clientHash(clientHashSecret(), clientAddress(request)));
    if (result.ok) return Response.json({ id: result.id, name: result.name, token: result.token }, { headers: { "Cache-Control": "no-store" } });
    if (result.locked) return Response.json({ error: "Too many wrong PINs. Try again in 15 minutes." }, { status: 429, headers: { "Retry-After": "900" } });
    return Response.json({ error: "Check the four numbers and try again." }, { status: 401 });
  } catch { return Response.json({ error: "Could not open the house. Try again." }, { status: 503 }); }
}
