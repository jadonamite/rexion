import { townById } from "./towns";
import { DEFAULT_SOURCES, taskDefaults, type DefaultSourceId, type Housing, type TimingGuidance } from "./defaults";

export type TaskProvenance = {
  origin: "template" | "farmer_edited" | "custom";
  templateId: string | null;
  sourceIds: DefaultSourceId[];
  sources: ({ id: DefaultSourceId } & typeof DEFAULT_SOURCES[DefaultSourceId])[];
  condition: string | null;
  guidance: TimingGuidance | null;
  sourceNote: string;
  equipmentConfirmed?: boolean;
  // How this farm's workers do the job, in the farmer's own words.
  how?: string;
  // Which warning the job is for; absent means a hot day.
  when?: "rain" | "cold";
};
export type HouseTask = { label: string; deadlineLocal: string; position: number; metadata: TaskProvenance };
export const customTaskProvenance = (): TaskProvenance => ({origin:"custom",templateId:null,sourceIds:[],sources:[],condition:null,guidance:null,sourceNote:"Farmer-written task."});
export type HouseSettings = {
  town: string;
  houseType: Housing;
  thresholdC: number;
  marginC: number;
  leadHours: number;
  rainOn: boolean;
  coldBelowC: number | null;
  capRunUsdc: string;
  capDayUsdc: string;
  tasks: HouseTask[];
};
export class HouseValidationError extends Error {}
export class HouseBudgetConflictError extends Error {}
export class HouseThrottledError extends Error {}
export const DAILY_RUN_LOCAL = "21:00";
export const validHouseId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export const validEditToken = (token: string) => /^[a-f0-9]{48}$/.test(token);
export function editTokenFromRequest(request: Request): string | null {
  const token = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{48})$/)?.[1];
  return token ?? null;
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HouseValidationError("Enter house settings.");
  return value as Record<string, unknown>;
}
function onlyKeys(value: Record<string, unknown>, keys: string[]) {
  if (Object.keys(value).some(key => !keys.includes(key))) throw new HouseValidationError("The settings contain an unsupported field.");
}
function text(value: unknown, label: string, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max || /[\u0000-\u001f\u007f]/.test(value)) throw new HouseValidationError(`${label} must contain 1 to ${max} characters.`);
  return value.trim();
}
function number(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) throw new HouseValidationError(`${label} must be between ${min} and ${max}.`);
  return value;
}
function amount(value: unknown, label: string): string {
  const raw = typeof value === "number" && Number.isSafeInteger(value) ? String(value) : value;
  if (typeof raw !== "string" || !/^[1-9]\d{0,18}$/.test(raw) || BigInt(raw) > 9_223_372_036_854_775_807n) throw new HouseValidationError(`${label} must be a positive whole number of USDC base units.`);
  return raw;
}
export function scheduledLeadHours(deadlineLocal: string): number {
  const [hour, minute] = deadlineLocal.split(":").map(Number);
  const [runHour, runMinute] = DAILY_RUN_LOCAL.split(":").map(Number);
  return 24 - runHour - runMinute / 60 + hour + minute / 60;
}
export function parseHouseSettings(input: unknown): HouseSettings {
  const v = object(input);
  onlyKeys(v,["town","houseType","thresholdC","marginC","leadHours","rainOn","coldBelowC","capRunUsdc","capDayUsdc","tasks","confirmed"]);
  if (v.confirmed !== true) throw new HouseValidationError("Review and confirm the tasks and times before saving.");
  const town = text(v.town,"Town",40);
  if (!townById(town)) throw new HouseValidationError("Choose a town from the list.");
  const houseType = v.houseType;
  if (houseType !== "open_sided" && houseType !== "controlled" && houseType !== "other") throw new HouseValidationError("Choose open-sided, controlled or other housing.");
  const thresholdC = number(v.thresholdC,"Threshold",0,60);
  const marginC = number(v.marginC,"Disagreement margin",0,20);
  const leadHours = number(v.leadHours,"Lead time",0,48);
  if (v.rainOn !== undefined && typeof v.rainOn !== "boolean") throw new HouseValidationError("Choose whether to be warned about rain.");
  const rainOn = v.rainOn === true;
  const coldBelowC = v.coldBelowC === undefined || v.coldBelowC === null ? null : number(v.coldBelowC,"Cold night limit",0,40);
  const capRunUsdc = amount(v.capRunUsdc,"Run cap"), capDayUsdc = amount(v.capDayUsdc,"Daily cap");
  if (BigInt(capDayUsdc) < BigInt(capRunUsdc)) throw new HouseValidationError("The daily cap must cover the run cap.");
  if (!Array.isArray(v.tasks) || v.tasks.length < 1 || v.tasks.length > 20) throw new HouseValidationError("Choose 1 to 20 tasks.");
  const tasks = v.tasks.map(value => {
    const task = object(value);
    onlyKeys(task,["label","deadlineLocal","templateId","equipmentConfirmed","position","how","when"]);
    if (task.when !== undefined && task.when !== "heat" && task.when !== "rain" && task.when !== "cold") throw new HouseValidationError("Choose hot day, rain or cold night for each job.");
    if (task.when === "rain" && !rainOn) throw new HouseValidationError("Turn on rain warnings before adding a rain job.");
    if (task.when === "cold" && coldBelowC === null) throw new HouseValidationError("Set a cold night limit before adding a cold night job.");
    if (task.position !== undefined && (!Number.isSafeInteger(task.position) || Number(task.position) < 0 || Number(task.position) > 19)) throw new HouseValidationError("Invalid task position.");
    const label = text(task.label,"Task label",200);
    if (typeof task.deadlineLocal !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(task.deadlineLocal)) throw new HouseValidationError("Set a valid local time for each task.");
    if (scheduledLeadHours(task.deadlineLocal) < leadHours) throw new HouseValidationError("A task is too early for the chosen lead time after the 21:00 Lagos daily run.");
    let metadata = customTaskProvenance();
    if (task.templateId !== undefined && task.templateId !== null) {
      if (typeof task.templateId !== "string") throw new HouseValidationError("Choose a known task template.");
      const template = taskDefaults({timingMode:"breeder",housing:houseType,hasMistingEquipment:true}).find(t => t.id === task.templateId);
      if (!template) throw new HouseValidationError("This task template is not available for the selected housing.");
      if (template.id === "misting" && task.equipmentConfirmed !== true) throw new HouseValidationError("Confirm suitable installed misting equipment before choosing this task.");
      const edited = label !== template.label;
      metadata = {origin:edited ? "farmer_edited" : "template",templateId:template.id,sourceIds:[...template.sourceIds],sources:template.sourceIds.map(id => ({id,...DEFAULT_SOURCES[id]})),condition:template.condition,guidance:template.guidance,sourceNote:edited ? "Task wording was edited by the farmer; sources describe the starting template." : "Preparation reminder adapted from the named sources.",...(template.id === "misting" ? {equipmentConfirmed:true} : {})};
    }
    if (task.how !== undefined && task.how !== null && task.how !== "") metadata = { ...metadata, how: text(task.how,"How the job is done",500) };
    if (task.when === "rain" || task.when === "cold") metadata = { ...metadata, when: task.when };
    return { label, deadlineLocal: task.deadlineLocal, metadata };
  }).sort((a,b) => a.deadlineLocal.localeCompare(b.deadlineLocal)).map((task,position) => ({...task,position}));
  return {town,houseType,thresholdC,marginC,leadHours,rainOn,coldBelowC,capRunUsdc,capDayUsdc,tasks};
}

export async function readHouseSettingsRequest(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new HouseValidationError("Send settings as JSON.");
  const reader = request.body?.getReader();
  if (!reader) throw new HouseValidationError("Enter house settings.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 32_768) { await reader.cancel(); throw new HouseValidationError("House settings are too large."); }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) {
    if (error instanceof HouseValidationError) throw error;
    throw new HouseValidationError("Enter valid JSON settings.");
  } finally { reader.releaseLock(); }
}

// Vercel sets x-forwarded-for; its first entry is the client address.
export function clientAddress(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim() || "unknown";
}
