import { createHmac } from "node:crypto";
import { beforeEach, expect, test, vi } from "vitest";
const mocks = vi.hoisted(() => ({ optOut: vi.fn(async () => 1) }));
vi.mock("../src/db/queries", () => ({ makeDatabase: () => ({ optOutPhone: mocks.optOut }) }));
import { GET, POST } from "../src/app/api/whatsapp/route";

const secret = "s".repeat(32);
const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: "2348031234567", type: "text", text: { body: "STOP" } }] } }] }] });
const sign = (b: string) => `sha256=${createHmac("sha256", secret).update(b).digest("hex")}`;
const post = (b: string, sig?: string) => POST(new Request("http://localhost/api/whatsapp", { method: "POST", body: b, headers: sig ? { "x-hub-signature-256": sig } : {} }));
const get = (q: string) => GET(new Request(`http://localhost/api/whatsapp?${q}`));
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(process.env, { DATABASE_URL: "postgresql://unused.invalid/x", WHATSAPP_APP_SECRET: secret, WHATSAPP_VERIFY_TOKEN: "verify-me" });
  delete process.env.WHATSAPP_TOKEN; delete process.env.WHATSAPP_PHONE_NUMBER_ID;
});

test("the handshake echoes the challenge only for the right token", async () => {
  const ok = await get("hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=1234");
  expect(ok.status).toBe(200);
  expect(await ok.text()).toBe("1234");
  expect((await get("hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1234")).status).toBe(403);
  expect((await get("hub.challenge=1234")).status).toBe(403);
});
test("without settings the webhook refuses", async () => {
  delete process.env.WHATSAPP_VERIFY_TOKEN; delete process.env.WHATSAPP_APP_SECRET;
  expect((await get("hub.mode=subscribe&hub.verify_token=x&hub.challenge=1")).status).toBe(503);
  expect((await post(body, sign(body))).status).toBe(503);
});
test("unsigned or wrongly signed deliveries never reach the database", async () => {
  expect((await post(body)).status).toBe(401);
  expect((await post(body, `sha256=${"0".repeat(64)}`)).status).toBe(401);
  expect((await post(body + " ", sign(body))).status).toBe(401);
  expect(mocks.optOut).not.toHaveBeenCalled();
});
test("a signed STOP opts the number out", async () => {
  expect((await post(body, sign(body))).status).toBe(200);
  expect(mocks.optOut).toHaveBeenCalledWith("+2348031234567");
});
