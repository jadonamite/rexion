import { databaseUrl, paymentConfig } from "../../../../../config";
import { makeDatabase } from "../../../../../db/queries";
import { runHouse } from "../../../../../core/run";
import { makeTelegraph } from "../../../../../telegraph/client";
import { listMiners } from "../../../../../telegraph/miners";

export const runtime = "nodejs";
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const token = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{48,128})$/i)?.[1];
  if (!token || !/^[a-f0-9-]{36}$/i.test(id)) return Response.json({ error: "Unauthorized" },{ status:401 });
  try {
    const db = makeDatabase(databaseUrl());
    const house = await db.houseForToken(id,token);
    if (!house) return Response.json({ error:"Unauthorized" },{ status:401 });
    const config = paymentConfig();
    const telegraph = makeTelegraph(config);
    const result = await runHouse(house,{ store:db.store,miners:() => listMiners(config.baseUrl),buy: (miner, body, max) => telegraph.askMiner(miner.id, body, undefined, max),maxPerCall:config.maxPerCall });
    return Response.json(result,{ headers:{ "Cache-Control":"no-store" } });
  } catch {
    return Response.json({ error:"Run unavailable. Check manually." },{ status:503 });
  }
}
