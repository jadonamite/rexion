import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import type { RunStore, House } from "../core/run";
import type { GradeStore, DueRun } from "../core/grading";
import { firedKinds, jobWhen, type Conditions, type Result } from "../core/decide";
import { HouseNameTakenError, OPEN_FAILS_PER_CLIENT, OPEN_FAILS_PER_HOUSE, OPEN_WINDOW_MIN, validSlug, verifyPin } from "../core/access";
import { HouseBudgetConflictError, HouseThrottledError, customTaskProvenance, parseHouseSettings, validEditToken, validHouseId, type HouseSettings } from "../core/houses";

export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export const CREATIONS_PER_CLIENT_DAY = 5;
export const CREATIONS_PER_DAY = 100;
export const clientHash = (secret: string, address: string) => createHmac("sha256", secret).update(address).digest("hex");
export function makeDatabase(url: string) {
  const sql = neon(url);
  const query = async (text: string, values: unknown[] = []) => await sql.query(text, values) as Record<string, unknown>[];
  const store: RunStore = {
    async createRun(house, date, now) {
      const rows = await query(`INSERT INTO runs(house_id,forecast_date,started_at,house_snapshot) VALUES($1,$2,$3,$4) RETURNING id`, [house.id,date,now.toISOString(),JSON.stringify(house)]);
      return String(rows[0].id);
    },
    async reserve(run, amount) {
      const rows = await query(`SELECT reserve_spend($1,$2) AS id`, [run,amount.toString()]);
      return rows[0].id ? String(rows[0].id) : null;
    },
    async settle(id, actual) { await query(`SELECT settle_spend($1,$2)`,[id,actual.toString()]); },
    async release(id) { await query(`SELECT release_spend($1)`,[id]); },
    async startPurchase(p) {
      const rows = await query(`INSERT INTO purchases(run_id,reservation_id,kind,town,target_date,miner_id,miner_slug,family,model,request_json,usable,reason,cost_usdc) VALUES($1,$2,'forecast',$3,$4,$5,$6,$7,$7,$8,false,'pending',0) RETURNING id`, [p.runId,p.reservationId,p.town,p.targetDate,p.miner.id,p.miner.slug,p.miner.family,JSON.stringify(p.request)]);
      return String(rows[0].id);
    },
    async finishPurchase(id,p) {
      const f = p.forecast;
      const body = p.response?.body as Record<string,unknown> | undefined;
      await query(`UPDATE purchases SET http_status=$2,result_json=$3,receipt_json=$4,usable=$5,reason=$6,temp_max_c=$7,cost_usdc=$8,signal_hash=$9,model_issued_at=$10,approximate=$11,temp_min_c=$12,rain=$13 WHERE id=$1`, [id,p.response?.status ?? null,JSON.stringify(p.response?.body ?? null),JSON.stringify(p.response?.receipt ?? null),f.usable,f.usable ? 'ok' : f.reason,f.usable ? f.maxC : null,p.cost.toString(),typeof body?.signal_hash === 'string' ? body.signal_hash : null,f.issuedAt ?? null,f.approximate ?? false,f.usable ? f.minC ?? null : null,f.usable ? f.rain ?? null : null]);
    },
    async completeRun(id,decision,cost,token) {
      await sql.transaction([
        sql.query(`UPDATE runs SET status='complete',result=$2,show_tasks=$3,cost_usdc=$4,conditions=$5,completed_at=now() WHERE id=$1 AND status='incomplete'`,[id,decision.result,decision.showTasks,cost.toString(),JSON.stringify(decision.conditions)]),
        ...(token ? [sql.query(`INSERT INTO cards(token,run_id) VALUES($1,$2)`,[token,id])] : []),
      ]);
    },
    async failRun(id,reason) { await query(`UPDATE runs SET failure_reason=$2,result='check_no_forecast',show_tasks=false,cost_usdc=(SELECT COALESCE(SUM(actual_usdc),0) FROM reservations WHERE run_id=$1 AND state='settled') WHERE id=$1 AND status='incomplete'`,[id,reason]); },
  };
  async function createHouse(input: unknown, client: string, access?: { name: string; slug: string; pinHash: string }): Promise<{ id: string; editToken: string }> {
    const settings = parseHouseSettings(input);
    if (!/^[a-f0-9]{64}$/.test(client)) throw new Error("Invalid client hash");
    const operatorId = randomUUID(), id = randomUUID(), editToken = randomBytes(24).toString("hex");
    try { await sql.transaction([
      sql.query(`SELECT record_house_creation($1,$2,$3)`,[client,CREATIONS_PER_CLIENT_DAY,CREATIONS_PER_DAY]),
      sql.query(`INSERT INTO operators(id,cap_run_usdc,cap_day_usdc) VALUES($1,$2,$3)`,[operatorId,settings.capRunUsdc,settings.capDayUsdc]),
      sql.query(`INSERT INTO houses(id,operator_id,edit_token_hash,town,house_type,threshold_c,margin_c,lead_hours,name,slug,pin_hash,rain_on,cold_below_c) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,[id,operatorId,tokenHash(editToken),settings.town,settings.houseType,settings.thresholdC,settings.marginC,settings.leadHours,access?.name ?? null,access?.slug ?? null,access?.pinHash ?? null,settings.rainOn,settings.coldBelowC]),
      sql.query(`INSERT INTO tasks(house_id,label,deadline_local,position,metadata) SELECT $1,t.label,t."deadlineLocal"::time,t.position,t.metadata FROM jsonb_to_recordset($2::jsonb) AS t(label text,"deadlineLocal" text,position integer,metadata jsonb)`,[id,JSON.stringify(settings.tasks)]),
    ]); } catch (error) {
      if (error instanceof Error && error.message.includes("house_creation_throttled")) throw new HouseThrottledError("Too many new houses right now. Try again tomorrow.");
      if (error instanceof Error && error.message.includes("houses_slug")) throw new HouseNameTakenError("That house name is taken. Try another.");
      throw error;
    }
    return { id, editToken };
  }
  async function houseSettingsForToken(id: string, token: string): Promise<(HouseSettings & { id: string; operatorId: string; name: string | null; slug: string | null }) | null> {
    if (!validHouseId(id) || !validEditToken(token)) return null;
    const rows = await query(`SELECT h.id,h.operator_id,h.name,h.slug,h.town,h.house_type,h.threshold_c,h.margin_c,h.lead_hours,h.rain_on,h.cold_below_c,o.cap_run_usdc,o.cap_day_usdc,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('label',t.label,'deadlineLocal',to_char(t.deadline_local,'HH24:MI'),'position',t.position,'metadata',t.metadata) ORDER BY t.position) FROM tasks t WHERE t.house_id=h.id),'[]'::jsonb) AS tasks
      FROM houses h JOIN operators o ON o.id=h.operator_id WHERE h.id=$1 AND (h.edit_token_hash=$2 OR EXISTS(SELECT 1 FROM house_sessions s WHERE s.house_id=h.id AND s.token_hash=$2)) AND h.active`,[id,tokenHash(token)]);
    if (!rows.length) return null;
    const h = rows[0];
    return {id:String(h.id),operatorId:String(h.operator_id),name:h.name === null ? null : String(h.name),slug:h.slug === null ? null : String(h.slug),town:String(h.town),houseType:String(h.house_type) as HouseSettings["houseType"],thresholdC:Number(h.threshold_c),marginC:Number(h.margin_c),leadHours:Number(h.lead_hours),rainOn:Boolean(h.rain_on),coldBelowC:h.cold_below_c === null ? null : Number(h.cold_below_c),capRunUsdc:String(h.cap_run_usdc),capDayUsdc:String(h.cap_day_usdc),tasks:h.tasks as HouseSettings["tasks"]};
  }
  async function updateHouse(id: string, token: string, input: unknown): Promise<boolean> {
    if (!validHouseId(id) || !validEditToken(token)) return false;
    const settings = parseHouseSettings(input);
    // A separate lock statement makes the following statement see the latest committed reservations.
    const results = await sql.transaction([
      sql.query(`SELECT o.id FROM operators o JOIN houses h ON h.operator_id=o.id WHERE h.id=$1 AND (h.edit_token_hash=$2 OR EXISTS(SELECT 1 FROM house_sessions s WHERE s.house_id=h.id AND s.token_hash=$2)) AND h.active FOR UPDATE OF o,h`,[id,tokenHash(token)]),
      sql.query(`WITH permitted AS (
        SELECT id,operator_id FROM houses WHERE id=$1 AND (edit_token_hash=$2 OR EXISTS(SELECT 1 FROM house_sessions s WHERE s.house_id=houses.id AND s.token_hash=$2)) AND active
      ), changed_operator AS (
        UPDATE operators o SET cap_run_usdc=$3,cap_day_usdc=$4
        WHERE o.id=(SELECT operator_id FROM permitted)
        AND $4::bigint >= (SELECT COALESCE(SUM(CASE WHEN state='settled' THEN actual_usdc ELSE amount_usdc END),0) FROM reservations WHERE operator_id=o.id AND (state='reserved' OR (state='settled' AND budget_date=(now() AT TIME ZONE 'Africa/Lagos')::date)))
        AND $3::bigint >= (SELECT COALESCE(MAX(total),0) FROM (SELECT SUM(CASE WHEN v.state='settled' THEN v.actual_usdc ELSE v.amount_usdc END) AS total FROM reservations v JOIN runs r ON r.id=v.run_id WHERE v.operator_id=o.id AND r.status='incomplete' AND v.state IN ('reserved','settled') GROUP BY v.run_id) AS outstanding)
        RETURNING id
      ), changed_house AS (
        UPDATE houses SET town=$5,house_type=$6,threshold_c=$7,margin_c=$8,lead_hours=$9,rain_on=$11,cold_below_c=$12
        WHERE id=(SELECT id FROM permitted) AND operator_id IN (SELECT id FROM changed_operator) RETURNING id
      ), cleared AS (
        DELETE FROM tasks WHERE house_id IN (SELECT id FROM changed_house) RETURNING id
      ), inserted AS (
        INSERT INTO tasks(house_id,label,deadline_local,position,metadata)
        SELECT h.id,t.label,t."deadlineLocal"::time,t.position,t.metadata FROM changed_house h CROSS JOIN jsonb_to_recordset($10::jsonb) AS t(label text,"deadlineLocal" text,position integer,metadata jsonb)
        WHERE (SELECT COUNT(*) FROM cleared)>=0 RETURNING id
      ) SELECT (SELECT id FROM changed_house) AS id,(SELECT COUNT(*) FROM inserted) AS task_count`,[id,tokenHash(token),settings.capRunUsdc,settings.capDayUsdc,settings.town,settings.houseType,settings.thresholdC,settings.marginC,settings.leadHours,JSON.stringify(settings.tasks),settings.rainOn,settings.coldBelowC]),
    ]);
    if (!results[0].length) return false;
    if (!results[1][0].id) throw new HouseBudgetConflictError("The caps cannot be lower than current spending or unresolved reservations.");
    return true;
  }
  async function houseForToken(id: string, token: string): Promise<House | null> {
    const settings = await houseSettingsForToken(id,token);
    if (!settings) return null;
    return {id:settings.id,operatorId:settings.operatorId,town:settings.town,thresholdC:settings.thresholdC,marginC:settings.marginC,leadHours:settings.leadHours,rainOn:settings.rainOn,coldBelowC:settings.coldBelowC,tasks:settings.tasks};
  }
  async function runDetails(id: string, houseId: string) {
    const rows = await query(`SELECT id,house_id,forecast_date,started_at,status,result,show_tasks,conditions,cost_usdc,failure_reason,house_snapshot FROM runs WHERE id=$1 AND house_id=$2`,[id,houseId]);
    if (!rows.length) return null;
    const purchases = await query(`SELECT id,miner_slug,family,model,model_issued_at,request_json,http_status,result_json,receipt_json,usable,reason,temp_max_c,temp_min_c,rain,cost_usdc,signal_hash,approximate FROM purchases WHERE run_id=$1 ORDER BY paid_at,id`,[id]);
    const reservations = await query(`SELECT amount_usdc,actual_usdc,state FROM reservations WHERE run_id=$1 ORDER BY created_at,id`,[id]);
    return { ...rows[0], purchases, reservations } as Record<string, unknown> & { purchases: Record<string,unknown>[]; reservations: Record<string,unknown>[] };
  }
  // The public name for a link, or null when no house uses it.
  async function houseBySlug(slug: string): Promise<{ id: string; name: string } | null> {
    if (!validSlug(slug)) return null;
    const rows = await query(`SELECT id,name FROM houses WHERE slug=$1 AND active`,[slug]);
    return rows.length ? { id: String(rows[0].id), name: String(rows[0].name) } : null;
  }
  // Checks a PIN under the attempt limits; on success the device gets its own key for this house.
  async function openHouse(slug: string, pin: string, client: string): Promise<{ ok: true; id: string; name: string; token: string } | { ok: false; locked: boolean }> {
    const rows = await query(`SELECT id,name,pin_hash FROM houses WHERE slug=$1 AND active AND pin_hash IS NOT NULL`,[slug]);
    if (!rows.length) return { ok: false, locked: false };
    const id = String(rows[0].id);
    const fails = await query(`SELECT
        (SELECT COUNT(*) FROM house_open_attempts WHERE house_id=$1 AND NOT ok AND at > now() - make_interval(mins => $3)) AS house_fails,
        (SELECT COUNT(*) FROM house_open_attempts WHERE client_hash=$2 AND NOT ok AND at > now() - interval '1 hour') AS client_fails`,[id,client,OPEN_WINDOW_MIN]);
    if (Number(fails[0].house_fails) >= OPEN_FAILS_PER_HOUSE || Number(fails[0].client_fails) >= OPEN_FAILS_PER_CLIENT) return { ok: false, locked: true };
    const ok = verifyPin(pin, String(rows[0].pin_hash));
    await query(`INSERT INTO house_open_attempts(house_id,client_hash,ok) VALUES($1,$2,$3)`,[id,client,ok]);
    if (!ok) return { ok: false, locked: false };
    const token = randomBytes(24).toString("hex");
    await query(`INSERT INTO house_sessions(token_hash,house_id) VALUES($1,$2)`,[tokenHash(token),id]);
    return { ok: true, id, name: String(rows[0].name), token };
  }
  async function cardForToken(token: string) {
    const rows = await query(`SELECT r.id,r.house_id,to_char(r.forecast_date,'YYYY-MM-DD') AS forecast_date,r.status,r.result,r.show_tasks,r.conditions,r.house_snapshot,r.cost_usdc,g.verdict,g.observed_max_c,g.obs_kind FROM cards c JOIN runs r ON r.id=c.run_id LEFT JOIN grades g ON g.run_id=r.id WHERE c.token=$1`,[token]);
    if (!rows.length) return null;
    const purchases = await query(`SELECT miner_slug,family,model,model_issued_at,temp_max_c,temp_min_c,rain,usable,reason,cost_usdc,signal_hash,approximate,receipt_json->>'receipt_hash' AS receipt_hash FROM purchases WHERE run_id=$1 ORDER BY paid_at,id`,[rows[0].id]);
    // The public capability grants the preparation card, without the operator capability or identity.
    const snapshot = rows[0].house_snapshot as House;
    const done = await query(`SELECT position FROM card_task_done WHERE card_token=$1 ORDER BY position`,[token]);
    return { id:rows[0].id,houseId:String(rows[0].house_id),forecastDate:String(rows[0].forecast_date),status:rows[0].status,result:rows[0].result,showTasks:rows[0].show_tasks,conditions:(rows[0].conditions ?? {}) as Conditions,coldBelowC:snapshot.coldBelowC ?? null,costUsdc:rows[0].cost_usdc,town:snapshot.town,thresholdC:snapshot.thresholdC,marginC:snapshot.marginC,tasks:snapshot.tasks.map(t => ({...t,metadata:t.metadata ?? customTaskProvenance()})),purchases,done:done.map(r => Number(r.position)),grade:rows[0].verdict ? {verdict:String(rows[0].verdict),observedC:Number(rows[0].observed_max_c),obsKind:String(rows[0].obs_kind)} : null };
  }
  // Ticks or unticks one job on a card. False when the card does not exist or has no job at that position.
  async function setTaskDone(token: string, position: number, done: boolean): Promise<boolean> {
    const rows = await query(`SELECT r.house_snapshot,r.show_tasks,r.conditions FROM cards c JOIN runs r ON r.id=c.run_id WHERE c.token=$1`,[token]);
    if (!rows.length) return false;
    const fired = firedKinds(Boolean(rows[0].show_tasks), rows[0].conditions as Conditions);
    const tasks = (rows[0].house_snapshot as House).tasks;
    if (!tasks.some(t => t.position === position && fired.has(jobWhen(t.metadata)))) return false;
    if (done) await query(`INSERT INTO card_task_done(card_token,position) VALUES($1,$2) ON CONFLICT DO NOTHING`,[token,position]);
    else await query(`DELETE FROM card_task_done WHERE card_token=$1 AND position=$2`,[token,position]);
    return true;
  }
  const gradeStore: GradeStore = {
    async dueRuns(today, oldest) {
      const rows = await query(`SELECT r.id,r.house_snapshot->>'town' AS town,to_char(r.forecast_date,'YYYY-MM-DD') AS forecast_date,r.result,r.show_tasks,(r.house_snapshot->>'thresholdC')::float8 AS threshold_c,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('purchaseId',p.id,'family',p.family,'minerSlug',p.miner_slug,'maxC',CASE WHEN p.usable THEN p.temp_max_c END) ORDER BY p.paid_at,p.id) FROM purchases p WHERE p.run_id=r.id AND p.kind='forecast'),'[]'::jsonb) AS forecasts
        FROM runs r WHERE r.status='complete' AND r.result IS NOT NULL AND r.forecast_date < $1::date AND r.forecast_date >= $2::date
        AND NOT EXISTS (SELECT 1 FROM grades g WHERE g.run_id=r.id) ORDER BY r.forecast_date,r.id`,[today,oldest]);
      return rows.map(r => ({id:String(r.id),town:String(r.town),forecastDate:String(r.forecast_date),result:r.result as Result,showTasks:Boolean(r.show_tasks),thresholdC:Number(r.threshold_c),forecasts:(r.forecasts as DueRun["forecasts"]).map(f => ({...f,purchaseId:String(f.purchaseId)}))}));
    },
    async findObservation(town, date) {
      const rows = await query(`SELECT id,temp_max_c,obs_kind FROM purchases WHERE kind='observation' AND town=$1 AND target_date=$2 AND usable ORDER BY CASE obs_kind WHEN 'station' THEN 0 ELSE 1 END,paid_at LIMIT 1`,[town,date]);
      return rows.length ? {purchaseId:String(rows[0].id),maxC:Number(rows[0].temp_max_c),kind:rows[0].obs_kind as "station" | "reanalysis"} : null;
    },
    async reserveObservation(amount) {
      const rows = await query(`SELECT reserve_observation($1) AS id`,[amount.toString()]);
      return rows[0].id ? String(rows[0].id) : null;
    },
    settle: store.settle,
    release: store.release,
    async startObservation(p) {
      const rows = await query(`INSERT INTO purchases(reservation_id,kind,town,target_date,miner_id,miner_slug,family,request_json,usable,reason,cost_usdc,obs_kind) VALUES($1,'observation',$2,$3,$4,$5,$6,$7,false,'pending',0,$6) RETURNING id`,[p.reservationId,p.town,p.date,p.miner.id,p.miner.slug,p.miner.kind,JSON.stringify(p.request)]);
      return String(rows[0].id);
    },
    async finishObservation(id,p) {
      const o = p.observation;
      const body = p.response?.body as Record<string,unknown> | undefined;
      await query(`UPDATE purchases SET http_status=$2,result_json=$3,receipt_json=$4,usable=$5,reason=$6,temp_max_c=$7,cost_usdc=$8,signal_hash=$9 WHERE id=$1`,[id,p.response?.status ?? null,JSON.stringify(p.response?.body ?? null),JSON.stringify(p.response?.receipt ?? null),o.usable,o.usable ? 'ok' : o.reason,o.usable ? o.maxC : null,p.cost.toString(),typeof body?.signal_hash === 'string' ? body.signal_hash : null]);
    },
    async saveGrade(runId, observation, grade) {
      await query(`INSERT INTO grades(run_id,observation_purchase_id,observed_max_c,obs_kind,verdict,provider_errors) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (run_id) DO NOTHING`,[runId,observation.purchaseId,observation.maxC,observation.kind,grade.verdict,JSON.stringify(grade.providerErrors)]);
    },
  };
  // Houses due for tonight's run: active, with tasks, and no finished or payment-uncertain run for that date.
  // Every house gets the evening check, even after a Check now earlier in the day; only a run in the last 3 hours (a retried schedule) is skipped.
  async function housesDueForRun(forecastDate: string): Promise<House[]> {
    const rows = await query(`SELECT h.id,h.operator_id,h.town,h.threshold_c,h.margin_c,h.lead_hours,h.rain_on,h.cold_below_c,
      (SELECT jsonb_agg(jsonb_build_object('label',t.label,'deadlineLocal',to_char(t.deadline_local,'HH24:MI'),'position',t.position,'metadata',t.metadata) ORDER BY t.position) FROM tasks t WHERE t.house_id=h.id) AS tasks
      FROM houses h WHERE h.active AND EXISTS (SELECT 1 FROM tasks t WHERE t.house_id=h.id)
      AND NOT EXISTS (SELECT 1 FROM runs r WHERE r.house_id=h.id AND r.forecast_date=$1::date AND r.started_at > now() - interval '3 hours' AND (r.status='complete' OR r.failure_reason='payment_unconfirmed'))
      ORDER BY h.created_at,h.id`,[forecastDate]);
    return rows.map(h => ({id:String(h.id),operatorId:String(h.operator_id),town:String(h.town),thresholdC:Number(h.threshold_c),marginC:Number(h.margin_c),leadHours:Number(h.lead_hours),rainOn:Boolean(h.rain_on),coldBelowC:h.cold_below_c === null ? null : Number(h.cold_below_c),tasks:h.tasks as House["tasks"]}));
  }
  // Run history for the operator's house page, newest first.
  async function houseRuns(houseId: string, limit = 30) {
    return await query(`SELECT r.id,to_char(r.forecast_date,'YYYY-MM-DD') AS forecast_date,r.started_at,r.status,r.result,r.show_tasks,r.conditions,r.cost_usdc,r.failure_reason,c.token AS card_token,g.verdict,g.observed_max_c,g.obs_kind,g.provider_errors
      FROM runs r LEFT JOIN cards c ON c.run_id=r.id LEFT JOIN grades g ON g.run_id=r.id WHERE r.house_id=$1 ORDER BY r.started_at DESC LIMIT $2`,[houseId,limit]);
  }
  // Public record: every graded forecast error, no house or operator data.
  async function gradedErrors() {
    const rows = await query(`SELECT g.provider_errors,g.verdict,g.obs_kind FROM grades g`);
    return rows.flatMap(r => (r.provider_errors as import("../core/grade").ProviderError[]).map(e => ({...e,obsKind:String(r.obs_kind)})));
  }
  // Phones that asked to be told about a house.
  async function savePush(houseId: string, role: "farmer" | "worker", sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
    await query(`INSERT INTO push_subscriptions(house_id,role,endpoint,p256dh,auth) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT (house_id,role,endpoint) DO UPDATE SET p256dh=EXCLUDED.p256dh,auth=EXCLUDED.auth`,[houseId,role,sub.endpoint,sub.keys.p256dh,sub.keys.auth]);
  }
  async function deletePush(houseId: string, role: "farmer" | "worker", endpoint: string) {
    await query(`DELETE FROM push_subscriptions WHERE house_id=$1 AND role=$2 AND endpoint=$3`,[houseId,role,endpoint]);
  }
  async function dropPushEndpoint(endpoint: string) {
    await query(`DELETE FROM push_subscriptions WHERE endpoint=$1`,[endpoint]);
  }
  async function pushTargets(houseId: string) {
    const house = await query(`SELECT town,name,slug,threshold_c FROM houses WHERE id=$1`,[houseId]);
    if (!house.length) return null;
    const subs = await query(`SELECT role,endpoint,p256dh,auth FROM push_subscriptions WHERE house_id=$1`,[houseId]);
    return { town:String(house[0].town), name:house[0].name ? String(house[0].name) : null, slug:house[0].slug ? String(house[0].slug) : null, thresholdC:Number(house[0].threshold_c),
      subs: subs.map(r => ({ role:String(r.role) as "farmer" | "worker", endpoint:String(r.endpoint), keys:{ p256dh:String(r.p256dh), auth:String(r.auth) } })) };
  }
  // WhatsApp sign-up. A number is only pending until it sends its code back; STOP or a new sign-up starts a fresh code.
  const MAX_WHATSAPP_PER_HOUSE = 6;
  const MAX_CODES_PER_HOUR = 5;
  type SignUp = { status: "pending"; code: string; expiresAt: Date } | { status: "confirmed" } | { status: "full" } | { status: "limited" };
  async function saveWhatsApp(houseId: string, role: "farmer" | "worker", phone: string, code: string): Promise<SignUp> {
    const known = await query(`SELECT opted_in_at IS NOT NULL AND opted_out_at IS NULL AS confirmed FROM whatsapp_recipients WHERE house_id=$1 AND phone=$2`,[houseId,phone]);
    if (known.length && known[0].confirmed) return { status: "confirmed" };
    if (!known.length) {
      const n = await query(`SELECT count(*)::int AS n FROM whatsapp_recipients WHERE house_id=$1 AND opted_out_at IS NULL`,[houseId]);
      if (Number(n[0].n) >= MAX_WHATSAPP_PER_HOUSE) return { status: "full" };
    }
    await query(`DELETE FROM whatsapp_code_requests WHERE at < now() - interval '1 day'`);
    const recent = await query(`SELECT count(*)::int AS n FROM whatsapp_code_requests WHERE house_id=$1 AND at > now() - interval '1 hour'`,[houseId]);
    if (Number(recent[0].n) >= MAX_CODES_PER_HOUR) return { status: "limited" };
    await query(`INSERT INTO whatsapp_code_requests(house_id) VALUES($1)`,[houseId]);
    const rows = await query(`INSERT INTO whatsapp_recipients(house_id,role,phone,verify_code,verify_expires_at) VALUES($1,$2,$3,$4,now() + interval '15 minutes')
      ON CONFLICT (house_id,phone) DO UPDATE SET role=EXCLUDED.role,opted_in_at=NULL,opted_out_at=NULL,verify_code=EXCLUDED.verify_code,verify_expires_at=EXCLUDED.verify_expires_at
      RETURNING verify_expires_at`,[houseId,role,phone,code]);
    return { status: "pending", code, expiresAt: new Date(rows[0].verify_expires_at as string) };
  }
  // The number sent back its code: opts it in for every house holding that code. Returns the farms to name in the reply.
  async function confirmWhatsApp(phone: string, code: string): Promise<Array<{ town: string; name: string | null }>> {
    const rows = await query(`UPDATE whatsapp_recipients r SET opted_in_at=now(),verify_code=NULL,verify_expires_at=NULL
      FROM houses h WHERE h.id=r.house_id AND r.phone=$1 AND r.verify_code=$2 AND r.verify_expires_at > now() AND r.opted_in_at IS NULL AND r.opted_out_at IS NULL
      RETURNING h.town,h.name`,[phone,code]);
    return rows.map(r => ({ town: String(r.town), name: r.name ? String(r.name) : null }));
  }
  async function whatsappState(houseId: string, phone: string): Promise<"none" | "pending" | "confirmed" | "stopped"> {
    const rows = await query(`SELECT opted_in_at,opted_out_at,verify_expires_at > now() AS live FROM whatsapp_recipients WHERE house_id=$1 AND phone=$2`,[houseId,phone]);
    if (!rows.length) return "none";
    const r = rows[0];
    if (r.opted_out_at) return "stopped";
    if (r.opted_in_at) return "confirmed";
    return r.live ? "pending" : "none";
  }
  async function removeWhatsApp(houseId: string, phone: string) {
    await query(`UPDATE whatsapp_recipients SET opted_out_at=now(),verify_code=NULL,verify_expires_at=NULL WHERE house_id=$1 AND phone=$2 AND opted_out_at IS NULL`,[houseId,phone]);
  }
  // STOP from a number applies to every house that number is in.
  async function optOutPhone(phone: string): Promise<number> {
    const rows = await query(`UPDATE whatsapp_recipients SET opted_out_at=now(),verify_code=NULL,verify_expires_at=NULL WHERE phone=$1 AND opted_out_at IS NULL RETURNING id`,[phone]);
    return rows.length;
  }
  async function whatsappTargets(houseId: string) {
    const house = await query(`SELECT town,name,slug FROM houses WHERE id=$1`,[houseId]);
    if (!house.length) return null;
    const rows = await query(`SELECT id,role,phone FROM whatsapp_recipients WHERE house_id=$1 AND opted_out_at IS NULL AND opted_in_at IS NOT NULL ORDER BY id`,[houseId]);
    return { town:String(house[0].town), name:house[0].name ? String(house[0].name) : null, slug:house[0].slug ? String(house[0].slug) : null,
      recipients: rows.map(r => ({ id:Number(r.id), role:String(r.role) as "farmer" | "worker", phone:String(r.phone) })) };
  }
  // True for the one caller that gets to send this card to this recipient.
  async function claimWhatsAppSend(cardToken: string, recipientId: number): Promise<boolean> {
    const rows = await query(`INSERT INTO whatsapp_sends(card_token,recipient_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING recipient_id`,[cardToken,recipientId]);
    return rows.length > 0;
  }
  async function finishWhatsAppSend(cardToken: string, recipientId: number, messageId: string | null) {
    if (messageId) await query(`UPDATE whatsapp_sends SET message_id=$3 WHERE card_token=$1 AND recipient_id=$2`,[cardToken,recipientId,messageId]);
    else await query(`DELETE FROM whatsapp_sends WHERE card_token=$1 AND recipient_id=$2`,[cardToken,recipientId]);
  }
  async function whatsappList(houseId: string) {
    const rows = await query(`SELECT role,phone FROM whatsapp_recipients WHERE house_id=$1 AND opted_out_at IS NULL AND opted_in_at IS NOT NULL ORDER BY id`,[houseId]);
    return rows.map(r => ({ role:String(r.role) as "farmer" | "worker", phone:String(r.phone) }));
  }
  async function logPushSend(houseId: string, role: string, host: string, status: number | null, error: string | null) {
    await query(`DELETE FROM push_send_log WHERE at < now() - interval '30 days'`);
    await query(`INSERT INTO push_send_log(house_id,role,host,status,error) VALUES($1,$2,$3,$4,$5)`,[houseId,role,host,status,error]);
  }
  async function houseIdForCard(token: string): Promise<string | null> {
    const rows = await query(`SELECT r.house_id FROM cards c JOIN runs r ON r.id=c.run_id WHERE c.token=$1`,[token]);
    return rows.length ? String(rows[0].house_id) : null;
  }
  return { store, gradeStore, createHouse, updateHouse, houseSettingsForToken, houseForToken, housesDueForRun, houseRuns, gradedErrors, runDetails, cardForToken, setTaskDone, houseBySlug, openHouse, savePush, deletePush, dropPushEndpoint, logPushSend, pushTargets, houseIdForCard, saveWhatsApp, confirmWhatsApp, whatsappState, removeWhatsApp, optOutPhone, whatsappTargets, claimWhatsAppSend, finishWhatsAppSend, whatsappList };
}
