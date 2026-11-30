import { createHash, timingSafeEqual } from "node:crypto";

// The scheduler sends "Authorization: Bearer <CRON_SECRET>".
export function cronAuthorized(request: Request, secret: string): boolean {
  const given = request.headers.get("authorization") ?? "";
  const a = createHash("sha256").update(given).digest(), b = createHash("sha256").update(`Bearer ${secret}`).digest();
  return timingSafeEqual(a, b);
}
