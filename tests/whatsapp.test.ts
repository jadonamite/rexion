import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { confirmLink, inboundMessages, newCode, maskPhone, normalizeNigerianPhone, readCommand, readOptIn, signatureValid, templatePayload, tokenMatches, whatIsComing } from "../src/core/whatsapp";
import { whatsappConfig, whatsappDisplayNumber } from "../src/config";
import { handleInbound, sendEveningCards } from "../src/server/whatsapp";

const config = { phoneNumberId: "111", token: "tok", apiVersion: "v23.0", templateName: "rexion_evening_card", siteUrl: "https://rexion.namite.xyz" };
const card = "a".repeat(48);

describe("phone numbers", () => {
  test("Nigerian mobile numbers become E.164", () => {
    for (const raw of ["08031234567", "0803 123 4567", "2348031234567", "+234 803 123 4567"]) expect(normalizeNigerianPhone(raw)).toBe("+2348031234567");
    expect(normalizeNigerianPhone("07012345678")).toBe("+2347012345678");
  });
  test("other numbers and junk are refused", () => {
    for (const raw of ["+14155550123", "0803123456", "080312345678", "08131234567x", "0603 123 4567", "", null, 8031234567, "+8031234567"]) expect(normalizeNigerianPhone(raw)).toBeNull();
  });
  test("a number is hidden in the middle", () => expect(maskPhone("+2348031234567")).toBe("+234803***67"));
});

describe("template payload", () => {
  test("holds farm, what is coming and the link, in order", () => {
    const p = templatePayload({ to: "+2348031234567", template: "rexion_evening_card", farm: "Ade Poultry", coming: "a hot day", link: "https://x.test/c/1" });
    expect(p).toEqual({ messaging_product: "whatsapp", recipient_type: "individual", to: "2348031234567", type: "template",
      template: { name: "rexion_evening_card", language: { code: "en" }, components: [{ type: "body", parameters: [{ type: "text", text: "Ade Poultry" }, { type: "text", text: "a hot day" }, { type: "text", text: "https://x.test/c/1" }] }] } });
  });
  test("variables carry no line breaks", () => {
    const p = templatePayload({ to: "+2348031234567", template: "t", farm: "Ade\n\n   Poultry", coming: "rain", link: "l" });
    expect(p.template.components?.[0].parameters[0].text).toBe("Ade Poultry");
  });
  test("hello_world takes no variables", () => {
    const p = templatePayload({ to: "+2348031234567", template: "hello_world", farm: "a", coming: "b", link: "c" });
    expect(p.template).toEqual({ name: "hello_world", language: { code: "en_US" } });
  });
  test("what is coming follows the same conditions as the phone message", () => {
    expect(whatIsComing({ result: "heat_job", showTasks: true })).toBe("a hot day");
    expect(whatIsComing({ result: "heat_job", showTasks: true, conditions: { rain: "one", cold: "both" } })).toBe("a hot day and rain and a cold night");
    expect(whatIsComing({ result: "quiet", showTasks: false, conditions: { cold: "both" } })).toBe("a cold night");
    expect(whatIsComing({ result: "quiet", showTasks: false })).toBeNull();
  });
});

describe("signature and handshake", () => {
  const secret = "app-secret";
  const body = JSON.stringify({ entry: [] });
  const sig = (b: string, s = secret) => `sha256=${createHmac("sha256", s).update(b).digest("hex")}`;
  test("accepts the right signature", () => expect(signatureValid(body, sig(body), secret)).toBe(true));
  test("rejects a wrong secret, a changed body, and malformed headers", () => {
    expect(signatureValid(body, sig(body, "other"), secret)).toBe(false);
    expect(signatureValid(body + " ", sig(body), secret)).toBe(false);
    for (const h of [null, "", "sha256=", "sha256=abc", sig(body).replace("sha256=", ""), `sha1=${"0".repeat(40)}`]) expect(signatureValid(body, h, secret)).toBe(false);
  });
  test("verify token compare", () => {
    expect(tokenMatches("abc", "abc")).toBe(true);
    expect(tokenMatches("abd", "abc")).toBe(false);
    expect(tokenMatches(null, "abc")).toBe(false);
  });
});

describe("opt-in and STOP", () => {
  test("a sign-up needs the tick and a valid number", () => {
    expect(readOptIn({ phone: "08031234567", consent: true })).toEqual({ phone: "+2348031234567" });
    expect(readOptIn({ phone: "08031234567", consent: false })).toHaveProperty("error");
    expect(readOptIn({ phone: "08031234567" })).toHaveProperty("error");
    expect(readOptIn({ phone: "+14155550123", consent: true })).toHaveProperty("error");
    expect(readOptIn(null)).toHaveProperty("error");
  });
  test("STOP is read in its usual spellings only", () => {
    for (const t of ["STOP", " stop ", "Stop.", "unsubscribe"]) expect(readCommand(t)).toEqual({ kind: "stop" });
    for (const t of ["please stop it later", "stopping", "done"]) expect(readCommand(t)).toEqual({ kind: "other" });
  });
  test("the confirmation message carries a six-digit code", () => {
    expect(readCommand("REXION 012345")).toEqual({ kind: "confirm", code: "012345" });
    expect(readCommand(" rexion  123456 ")).toEqual({ kind: "confirm", code: "123456" });
    for (const t of ["REXION 12345", "REXION 1234567", "REXION", "hello REXION 123456"]) expect(readCommand(t)).toEqual({ kind: "other" });
  });
  test("codes are six digits and the link opens WhatsApp with the message ready", () => {
    for (let i = 0; i < 50; i++) expect(newCode()).toMatch(/^\d{6}$/);
    expect(confirmLink("2349000000000", "012345")).toBe("https://wa.me/2349000000000?text=REXION%20012345");
    expect(whatsappDisplayNumber({ WHATSAPP_DISPLAY_NUMBER: "+234 900 000 0000" })).toBe("2349000000000");
    expect(whatsappDisplayNumber({})).toBeNull();
  });
  test("inbound text from a delivery is read; other types are ignored", () => {
    const body = { entry: [{ changes: [{ value: { messages: [
      { from: "2348031234567", type: "text", text: { body: "STOP" } },
      { from: "2348031234567", type: "audio", audio: { id: "x" } },
      { from: "bad", type: "text", text: { body: "STOP" } },
    ] } }] }] };
    expect(inboundMessages(body)).toEqual([{ from: "+2348031234567", text: "STOP" }]);
    expect(inboundMessages({})).toEqual([]);
  });
});

function fakeDb(recipients: Array<{ id: number; role: "farmer" | "worker"; phone: string }>) {
  const claims = new Set<string>();
  return {
    claims,
    whatsappTargets: vi.fn(async () => ({ town: "kano", name: "Ade Poultry", slug: "ade", recipients })),
    claimWhatsAppSend: vi.fn(async (c: string, id: number) => { const k = `${c}:${id}`; if (claims.has(k)) return false; claims.add(k); return true; }),
    finishWhatsAppSend: vi.fn(async (c: string, id: number, m: string | null) => { if (!m) claims.delete(`${c}:${id}`); }),
    optOutPhone: vi.fn(async (phone: string) => (recipients.some(r => r.phone === phone) ? 1 : 0)),
    confirmWhatsApp: vi.fn(async () => []),
  };
}
const ok = () => vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 }));
const hot = { result: "heat_job" as const, showTasks: true, cardToken: card };

describe("sending", () => {
  let doFetch: ReturnType<typeof ok>;
  beforeEach(() => { doFetch = ok(); vi.spyOn(console, "log").mockImplementation(() => {}); vi.spyOn(console, "warn").mockImplementation(() => {}); });

  test("no send without settings", async () => {
    const db = fakeDb([{ id: 1, role: "worker", phone: "+2348031234567" }]);
    expect(await sendEveningCards(db as never, "h", hot, { config: null, fetch: doFetch as never })).toEqual({ sent: 0 });
    expect(doFetch).not.toHaveBeenCalled();
  });
  test("settings are read from the environment and stay off when missing", () => {
    expect(whatsappConfig({})).toBeNull();
    expect(whatsappConfig({ WHATSAPP_TOKEN: "t" })).toBeNull();
    expect(whatsappConfig({ WHATSAPP_TOKEN: "t", WHATSAPP_PHONE_NUMBER_ID: "1" })).toMatchObject({ templateName: "rexion_evening_card", apiVersion: "v23.0" });
  });
  test("no send without opted-in recipients", async () => {
    const db = fakeDb([]);
    expect(await sendEveningCards(db as never, "h", hot, { config, fetch: doFetch as never })).toEqual({ sent: 0 });
    expect(doFetch).not.toHaveBeenCalled();
  });
  test("no send when there is no card or nothing is coming", async () => {
    const db = fakeDb([{ id: 1, role: "worker", phone: "+2348031234567" }]);
    await sendEveningCards(db as never, "h", { result: "check_no_forecast", cardToken: null }, { config, fetch: doFetch as never });
    await sendEveningCards(db as never, "h", { result: "quiet", showTasks: false, cardToken: card }, { config, fetch: doFetch as never });
    expect(doFetch).not.toHaveBeenCalled();
  });
  test("each opted-in number gets the card once, even if the run is repeated", async () => {
    const db = fakeDb([{ id: 1, role: "farmer", phone: "+2348031234567" }, { id: 2, role: "worker", phone: "+2347012345678" }]);
    expect(await sendEveningCards(db as never, "h", hot, { config, fetch: doFetch as never })).toEqual({ sent: 2 });
    expect(await sendEveningCards(db as never, "h", hot, { config, fetch: doFetch as never })).toEqual({ sent: 0 });
    expect(doFetch).toHaveBeenCalledTimes(2);
    const [url, init] = doFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v23.0/111/messages");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    const sent = JSON.parse(String(init.body));
    expect(sent.to).toBe("2348031234567");
    expect(sent.template.components[0].parameters.map((p: { text: string }) => p.text)).toEqual(["Ade Poultry", "a hot day", `https://rexion.namite.xyz/c/${card}`]);
  });
  test("a refused send frees the claim so a later run can try again", async () => {
    const db = fakeDb([{ id: 1, role: "worker", phone: "+2348031234567" }]);
    const bad = vi.fn(async () => new Response("{}", { status: 400 }));
    expect(await sendEveningCards(db as never, "h", hot, { config, fetch: bad as never })).toEqual({ sent: 0 });
    expect(db.claims.size).toBe(0);
    expect(await sendEveningCards(db as never, "h", hot, { config, fetch: doFetch as never })).toEqual({ sent: 1 });
  });
  test("STOP opts the number out and is confirmed", async () => {
    const db = fakeDb([{ id: 1, role: "worker", phone: "+2348031234567" }]);
    const r = await handleInbound(db as never, [{ from: "+2348031234567", text: "STOP" }, { from: "+2348031234567", text: "hello" }], { config, fetch: doFetch as never });
    expect(r).toEqual({ stopped: 1, confirmed: 0 });
    expect(db.optOutPhone).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String((doFetch.mock.calls[0] as unknown as [string, RequestInit])[1].body)).text.body).toMatch(/not get Rexion messages/);
  });
});
