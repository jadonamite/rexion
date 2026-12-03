// Runs the real SQL of the sign-up and confirmation flow on an in-memory Postgres.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

const pg = vi.hoisted(() => ({ db: null as null | { query: (t: string, v?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> } }));
vi.mock("@neondatabase/serverless", () => ({ neon: () => ({ query: async (t: string, v: unknown[] = []) => (await pg.db!.query(t, v)).rows }) }));
const webpush = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("web-push", () => ({ default: { setVapidDetails: () => {}, sendNotification: (...a: unknown[]) => webpush.send(...a) } }));
import { makeDatabase } from "../src/db/queries";
import { handleInbound } from "../src/server/whatsapp";
import { notifyHouse } from "../src/server/notify";

const config = { phoneNumberId: "111", token: "tok", apiVersion: "v23.0", templateName: "rexion_evening_card", siteUrl: "https://rexion.namite.xyz" };
const A = "+2348031234567", B = "+2347012345678";
let db: ReturnType<typeof makeDatabase>, raw: PGlite, house: string, other: string;
const sent = () => vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 }));

beforeAll(async () => {
  raw = new PGlite();
  await raw.exec(readFileSync(new URL("../src/db/schema.sql", import.meta.url), "utf8"));
  pg.db = raw as never;
  db = makeDatabase("postgresql://unused.invalid/x");
  const op = (await raw.query<{ id: string }>(`INSERT INTO operators(cap_run_usdc,cap_day_usdc) VALUES(20000,40000) RETURNING id`)).rows[0].id;
  const mk = async (name: string) => (await raw.query<{ id: string }>(`INSERT INTO houses(operator_id,edit_token_hash,town,house_type,threshold_c,lead_hours,name) VALUES($1,md5($2) || md5($2 || 'x'),'kano','broiler',34,2,$2) RETURNING id`, [op, name])).rows[0].id;
  house = await mk("Ade Poultry"); other = await mk("Other Farm");
});
beforeEach(async () => { await raw.exec(`DELETE FROM whatsapp_recipients; DELETE FROM whatsapp_code_requests; DELETE FROM push_send_log;`); vi.spyOn(console, "log").mockImplementation(() => {}); vi.spyOn(console, "warn").mockImplementation(() => {}); });

const pending = async (h: string, phone: string, code = "123456") => { const r = await db.saveWhatsApp(h, "worker", phone, code); expect(r.status).toBe("pending"); return code; };

describe("number verification", () => {
  test("signing up makes a pending row that is not sent to", async () => {
    await pending(house, A);
    expect(await db.whatsappState(house, A)).toBe("pending");
    expect((await db.whatsappTargets(house))!.recipients).toEqual([]);
    expect(await db.whatsappList(house)).toEqual([]);
  });
  test("the right code from the same number opts it in and is answered with the farm name", async () => {
    await pending(house, A);
    const fetchMock = sent();
    expect(await handleInbound(db, [{ from: A, text: "rexion 123456" }], { config, fetch: fetchMock as never })).toEqual({ stopped: 0, confirmed: 1 });
    expect(await db.whatsappState(house, A)).toBe("confirmed");
    expect((await db.whatsappTargets(house))!.recipients.map(r => r.phone)).toEqual([A]);
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)).text.body).toBe("You'll get Rexion's evening job card for Ade Poultry here. Reply STOP to stop.");
  });
  test("a wrong code does nothing", async () => {
    await pending(house, A);
    const f = sent();
    expect(await handleInbound(db, [{ from: A, text: "REXION 654321" }], { config, fetch: f as never })).toEqual({ stopped: 0, confirmed: 0 });
    expect(await db.whatsappState(house, A)).toBe("pending");
    expect(f).not.toHaveBeenCalled();
  });
  test("a code sent from another number does nothing", async () => {
    await pending(house, A);
    expect((await handleInbound(db, [{ from: B, text: "REXION 123456" }], { config, fetch: sent() as never })).confirmed).toBe(0);
    expect(await db.whatsappState(house, A)).toBe("pending");
  });
  test("an expired code does nothing", async () => {
    await pending(house, A);
    await raw.exec(`UPDATE whatsapp_recipients SET verify_expires_at = now() - interval '1 minute'`);
    expect((await handleInbound(db, [{ from: A, text: "REXION 123456" }], { config, fetch: sent() as never })).confirmed).toBe(0);
    expect(await db.whatsappState(house, A)).toBe("none");
    expect((await db.whatsappTargets(house))!.recipients).toEqual([]);
  });
  test("a code works once", async () => {
    await pending(house, A);
    await handleInbound(db, [{ from: A, text: "REXION 123456" }], { config: null });
    expect((await handleInbound(db, [{ from: A, text: "REXION 123456" }], { config: null })).confirmed).toBe(0);
  });
  test("the code lasts fifteen minutes", async () => {
    const r = await db.saveWhatsApp(house, "worker", A, "111111");
    if (r.status !== "pending") throw new Error("expected pending");
    const mins = (r.expiresAt.getTime() - Date.now()) / 60000;
    expect(mins).toBeGreaterThan(14); expect(mins).toBeLessThan(16);
  });
  test("signing up a confirmed number changes nothing", async () => {
    await pending(house, A);
    await handleInbound(db, [{ from: A, text: "REXION 123456" }], { config: null });
    expect(await db.saveWhatsApp(house, "worker", A, "999999")).toEqual({ status: "confirmed" });
  });
  test("after STOP the number needs a new code to come back", async () => {
    await pending(house, A);
    await handleInbound(db, [{ from: A, text: "REXION 123456" }], { config: null });
    await handleInbound(db, [{ from: A, text: "STOP" }], { config: null });
    expect(await db.whatsappState(house, A)).toBe("stopped");
    expect((await db.whatsappTargets(house))!.recipients).toEqual([]);
    expect((await handleInbound(db, [{ from: A, text: "REXION 123456" }], { config: null })).confirmed).toBe(0);
    await pending(house, A, "222222");
    expect((await db.whatsappTargets(house))!.recipients).toEqual([]);
    await handleInbound(db, [{ from: A, text: "REXION 222222" }], { config: null });
    expect(await db.whatsappState(house, A)).toBe("confirmed");
  });
  test("no evening send reaches an unverified number", async () => {
    await pending(house, A);
    const f = sent();
    const { sendEveningCards } = await import("../src/server/whatsapp");
    // a card is needed for the send claim
    expect(await sendEveningCards(db, house, { result: "heat_job", showTasks: true, cardToken: "a".repeat(48) }, { config, fetch: f as never })).toEqual({ sent: 0 });
    expect(f).not.toHaveBeenCalled();
  });
  test("at most five codes per house per hour", async () => {
    for (let i = 0; i < 5; i++) expect((await db.saveWhatsApp(house, "worker", i % 2 ? A : B, String(100000 + i))).status).toBe("pending");
    expect((await db.saveWhatsApp(house, "worker", A, "555555")).status).toBe("limited");
    expect((await db.saveWhatsApp(other, "worker", A, "555555")).status).toBe("pending");
    await raw.exec(`UPDATE whatsapp_code_requests SET at = now() - interval '61 minutes' WHERE house_id='${house}'`);
    expect((await db.saveWhatsApp(house, "worker", A, "666666")).status).toBe("pending");
  });
  test("a house holds at most six numbers", async () => {
    for (let i = 0; i < 6; i++) await raw.query(`INSERT INTO whatsapp_recipients(house_id,role,phone) VALUES($1,'worker',$2)`, [house, `+23480312345${60 + i}`]);
    expect((await db.saveWhatsApp(house, "worker", "+2348099999999", "123123")).status).toBe("full");
  });
});

describe("web push send log", () => {
  const sub = (n: number) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/secret-${n}`, p256dh: "p", auth: "a" });
  beforeEach(async () => {
    Object.assign(process.env, { VAPID_PUBLIC_KEY: "pub", VAPID_PRIVATE_KEY: "priv" });
    await raw.exec(`DELETE FROM push_subscriptions`);
    for (const n of [1, 2, 3]) await raw.query(`INSERT INTO push_subscriptions(house_id,role,endpoint,p256dh,auth) VALUES($1,'farmer',$2,'p','a')`, [house, sub(n).endpoint]);
    webpush.send.mockReset();
  });
  test("logs host and status only, and drops dead subscriptions on 404 and 410", async () => {
    webpush.send.mockResolvedValueOnce({ statusCode: 201 }).mockRejectedValueOnce(Object.assign(new Error("gone"), { statusCode: 410 })).mockRejectedValueOnce(Object.assign(new Error("net"), { code: "ECONNRESET" }));
    const r = await notifyHouse(db, house, { result: "heat_job", showTasks: true, cardToken: "b".repeat(48) });
    expect(r.sent).toBe(1);
    const log = (await raw.query<Record<string, unknown>>(`SELECT host,status,error FROM push_send_log ORDER BY id`)).rows;
    expect(log).toEqual([{ host: "fcm.googleapis.com", status: 201, error: null }, { host: "fcm.googleapis.com", status: 410, error: null }, { host: "fcm.googleapis.com", status: null, error: "ECONNRESET" }]);
    expect(JSON.stringify(log)).not.toContain("secret");
    expect((await raw.query(`SELECT endpoint FROM push_subscriptions ORDER BY id`)).rows.map((x: Record<string, unknown>) => x.endpoint)).toEqual([sub(1).endpoint, sub(3).endpoint]);
    expect((console.log as unknown as { mock: { calls: string[][] } }).mock.calls.flat().join("\n")).not.toContain("secret");
  });
});
