// Sends the evening card over WhatsApp and handles replies. Sends only to numbers that opted in, once per card.
import { whatsappConfig, type WhatsAppConfig } from "../config";
import type { Conditions, Result } from "../core/decide";
import { pushMessages } from "../core/push";
import { townById } from "../core/towns";
import { STOPPED_REPLY, confirmedReply, readCommand, templatePayload, textPayload, whatIsComing, type Inbound } from "../core/whatsapp";
import type { makeDatabase } from "../db/queries";

type Db = ReturnType<typeof makeDatabase>;
type Fetch = typeof fetch;
type Deps = { config?: WhatsAppConfig | null; fetch?: Fetch };

// Posts one message to the Cloud API. Returns the message id, or null when it was not accepted.
export async function postMessage(config: WhatsAppConfig, body: object, doFetch: Fetch = fetch): Promise<string | null> {
  try {
    const res = await doFetch(`https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`, {
      method: "POST", headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" }, body: JSON.stringify(body),
    });
    if (!res.ok) { console.warn(`WhatsApp send refused: ${res.status}`); return null; }
    const json = (await res.json().catch(() => null)) as { messages?: Array<{ id?: unknown }> } | null;
    const id = json?.messages?.[0]?.id;
    return typeof id === "string" ? id : null;
  } catch {
    console.warn("WhatsApp send failed: network error");
    return null;
  }
}

type Run = { result: Result; showTasks?: boolean; cardToken: string | null; conditions?: Conditions };

// The evening card to every opted-in number of one house. Uses the same conditions as the phone messages.
export async function sendEveningCards(db: Db, houseId: string, run: Run, deps: Deps = {}) {
  const config = deps.config === undefined ? whatsappConfig() : deps.config;
  if (!config) { console.log("WhatsApp is off: sending settings are missing."); return { sent: 0 }; }
  if (!run.cardToken) return { sent: 0 };
  const t = await db.whatsappTargets(houseId);
  if (!t || !t.recipients.length) return { sent: 0 };
  const place = townById(t.town)?.name ?? t.town;
  const showTasks = Boolean(run.showTasks);
  const m = pushMessages({ place, thresholdC: 0, result: run.result, showTasks, houseUrl: "/", cardToken: run.cardToken, conditions: run.conditions });
  const coming = whatIsComing({ result: run.result, showTasks, conditions: run.conditions });
  if (!coming) return { sent: 0 };
  const link = `${config.siteUrl}/c/${run.cardToken}`;
  let sent = 0, failed = 0;
  for (const r of t.recipients) {
    if (!(r.role === "farmer" ? m.farmer : m.worker)) continue;
    if (!(await db.claimWhatsAppSend(run.cardToken, r.id))) continue;
    const id = await postMessage(config, templatePayload({ to: r.phone, template: config.templateName, farm: t.name ?? place, coming, link }), deps.fetch);
    await db.finishWhatsAppSend(run.cardToken, r.id, id);
    if (id) sent++; else failed++;
  }
  console.log(`WhatsApp evening card: ${sent} sent, ${failed} failed`);
  return { sent };
}

// Replies from people. REXION and a code from the same number opts it in; STOP opts it out everywhere.
// Both are answered in free text, which WhatsApp allows because the person just wrote to us.
export async function handleInbound(db: Db, messages: Inbound[], deps: Deps = {}) {
  const config = deps.config === undefined ? whatsappConfig() : deps.config;
  let stopped = 0, confirmed = 0;
  for (const m of messages) {
    const cmd = readCommand(m.text);
    if (cmd.kind === "stop") {
      if (await db.optOutPhone(m.from)) stopped++;
      if (config) await postMessage(config, textPayload(m.from, STOPPED_REPLY), deps.fetch);
    } else if (cmd.kind === "confirm") {
      const farms = await db.confirmWhatsApp(m.from, cmd.code);
      confirmed += farms.length;
      if (config) for (const f of farms) await postMessage(config, textPayload(m.from, confirmedReply(f.name ?? townById(f.town)?.name ?? f.town)), deps.fetch);
    }
  }
  return { stopped, confirmed };
}
