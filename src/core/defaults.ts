export type DefaultSourceId = "komolafe_2023" | "aviagen_hot_weather_2016" | "aviagen_open_sided_2016";
export const DEFAULT_SOURCES: Readonly<Record<DefaultSourceId, { title: string; url: string; section: string; evidence: "full_document" | "publisher_index_excerpt" }>> = {
  komolafe_2023: {
    title: "Komolafe et al., Oyo State broiler heat-stress study (2023)",
    url: "https://journals.unizik.edu.ng/faic/article/view/1939",
    section: "Page 276, introduction and methodology", evidence: "full_document",
  },
  aviagen_hot_weather_2016: {
    title: "Aviagen Brief: Broiler Management in Hot Weather (2016)",
    url: "https://aviagen.com/assets/Tech_Center/Broiler_Breeder_Tech_Articles/English/AviagenBrief-BroilerMgtHotWeather-EN-16.pdf",
    section: "Pages 6, 9 and 11: drinking water, cooling and feeding", evidence: "full_document",
  },
  aviagen_open_sided_2016: {
    title: "Aviagen: A Guide to Managing Broilers in Open-Sided Housing (2016)",
    url: "https://ap.aviagen.com/assets/Tech_Center/Broiler_Breeder_Tech_Articles/English/AVIAEnvMgtOpenSidedHseBroiler-EN-2016.pdf",
    section: "Feeding in Hot Periods", evidence: "publisher_index_excerpt",
  },
};

export const DEFAULT_THRESHOLD_C = 34;
export const DEFAULT_THRESHOLD_SOURCE: DefaultSourceId = "komolafe_2023";
export const THRESHOLD_NOTE = "34 °C is an editable outdoor preparation threshold. The Nigerian study quotes ICAR (2010); this is not a safe indoor temperature for every flock.";
export const TASK_TIMING_HELP = "Set times for your farm, or use the breeder guidance to help choose them. The guides do not give clock times for water or ventilation checks. Review every task and time before saving; you can edit, remove or add tasks.";

export type TimingMode = "farmer" | "breeder";
export type Housing = "open_sided" | "controlled" | "other";
export type TimingGuidance =
  | { kind: "continuous" | "farm_conditions"; text: string; sourceIds: DefaultSourceId[] }
  | { kind: "cooler_feeding_windows"; beforeLocal: "11:00"; afterLocal: "16:00"; text: string; sourceIds: DefaultSourceId[] };
export type TaskDraft = {
  id: string;
  label: string;
  deadlineLocal: string | null;
  selected: boolean;
  sourceIds: DefaultSourceId[];
  guidance: TimingGuidance | null;
  condition: string | null;
  equipmentConfirmed?: boolean;
};

export function taskDefaults(options: { timingMode: TimingMode; housing: Housing; hasMistingEquipment: boolean }): TaskDraft[] {
  const breeder = options.timingMode === "breeder";
  const tasks: TaskDraft[] = [
    {
      id: "water", label: "Check the supply of clean, cool drinking water", deadlineLocal: null, selected: true,
      sourceIds: ["komolafe_2023", "aviagen_hot_weather_2016"],
      guidance: breeder ? { kind: "continuous", text: "Keep clean, fresh drinking water available throughout hot weather. Set a check time that suits your water supply.", sourceIds: ["aviagen_hot_weather_2016"] } : null,
      condition: null,
    },
    {
      id: "ventilation", label: "Check ventilation and fan readiness", deadlineLocal: null, selected: true,
      sourceIds: ["komolafe_2023", "aviagen_hot_weather_2016"],
      guidance: breeder ? { kind: "farm_conditions", text: "Adjust ventilation for your house, bird age and flock behaviour. The guide does not set a clock time for this check.", sourceIds: ["aviagen_hot_weather_2016"] } : null,
      condition: "Follow your house's ventilation plan; opening sides or running fans is not suitable for every flock or housing system.",
    },
  ];
  if (options.hasMistingEquipment) tasks.push({
    id: "misting", label: "Check whether misting is suitable for today's house conditions", deadlineLocal: null, selected: false,
    sourceIds: ["komolafe_2023", "aviagen_hot_weather_2016"],
    guidance: breeder ? { kind: "farm_conditions", text: "Cooling decisions depend on measured house temperature and humidity, working airflow and the equipment instructions, rather than the clock alone.", sourceIds: ["aviagen_hot_weather_2016"] } : null,
    condition: "Only for suitable installed equipment. Do not start misting from the outdoor forecast alone. Check house humidity and airflow first; Aviagen advises against evaporative cooling above 75% relative humidity.",
  });
  if (breeder && options.housing === "open_sided") tasks.push({
    id: "feeding-plan", label: "Review the feeding plan for cooler periods", deadlineLocal: null, selected: false,
    sourceIds: ["aviagen_hot_weather_2016", "aviagen_open_sided_2016"],
    guidance: {
      kind: "cooler_feeding_windows", beforeLocal: "11:00", afterLocal: "16:00",
      text: "The open-sided broiler guide suggests feeding in cooler periods before 11:00 and after 16:00. These are feeding windows, not a deadline for this review. Choose a review time for your farm.",
      sourceIds: ["aviagen_open_sided_2016"],
    },
    condition: "Optional for broilers in open-sided housing. Preserve adequate feed intake; this reminder does not prescribe feed withdrawal or a diet change.",
  });
  return tasks;
}

export function confirmTaskSchedule(drafts: TaskDraft[], confirmed: boolean): { label: string; deadlineLocal: string; position: number; templateId?: string; equipmentConfirmed?: boolean }[] {
  if (!confirmed) throw new Error("Review and confirm the tasks and times before saving.");
  const selected = drafts.filter(task => task.selected);
  if (!selected.length) throw new Error("Choose at least one task.");
  const scheduled = selected.map(task => {
    const label = task.label.trim();
    if (!label || label.length > 200) throw new Error("Task labels must contain 1 to 200 characters.");
    if (!task.deadlineLocal || !/^([01]\d|2[0-3]):[0-5]\d$/.test(task.deadlineLocal)) throw new Error("Set a valid local time for each selected task.");
    if (task.id === "misting" && task.equipmentConfirmed !== true) throw new Error("Confirm suitable installed misting equipment before choosing this task.");
    const known = ["water","ventilation","misting","feeding-plan"].includes(task.id);
    return { label, deadlineLocal: task.deadlineLocal, ...(known ? {templateId:task.id} : {}), ...(task.id === "misting" ? {equipmentConfirmed:true} : {}) };
  });
  return scheduled.sort((a, b) => a.deadlineLocal.localeCompare(b.deadlineLocal)).map((task, position) => ({ ...task, position }));
}
