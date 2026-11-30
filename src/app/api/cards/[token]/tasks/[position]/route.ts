import { databaseUrl } from "../../../../../../config";
import { makeDatabase } from "../../../../../../db/queries";

export const runtime = "nodejs";
type Context = { params: Promise<{ token: string; position: string }> };
const notFound = () => Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });

// The card link is the capability: whoever holds it can tick (POST) or untick (DELETE) a job.
async function mark(context: Context, done: boolean) {
  const { token, position } = await context.params;
  if (!/^[a-f0-9]{48}$/.test(token) || !/^(1?\d)$/.test(position)) return notFound();
  try {
    const ok = await makeDatabase(databaseUrl()).setTaskDone(token, Number(position), done);
    return ok ? Response.json({ position: Number(position), done }, { headers: { "Cache-Control": "no-store" } }) : notFound();
  } catch {
    return Response.json({ error: "Could not save. Try again." }, { status: 503 });
  }
}
export const POST = (_: Request, context: Context) => mark(context, true);
export const DELETE = (_: Request, context: Context) => mark(context, false);
