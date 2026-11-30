import { expect, test } from "vitest";
import { confirmTaskSchedule, DEFAULT_SOURCES, DEFAULT_THRESHOLD_C, taskDefaults, type TaskDraft } from "../src/core/defaults";
const options = { timingMode: "breeder" as const, housing: "open_sided" as const, hasMistingEquipment: true };

test("threshold and preparation actions retain their named source without invented clock times", () => {
  expect(DEFAULT_THRESHOLD_C).toBe(34);
  const tasks = taskDefaults(options);
  expect(tasks.every(t => t.deadlineLocal === null)).toBe(true);
  expect(tasks.filter(t => t.selected).map(t => t.id)).toEqual(["water", "ventilation"]);
  for (const task of tasks) for (const sourceId of task.sourceIds) expect(DEFAULT_SOURCES[sourceId].url).toMatch(/^https:/);
});
test("breeder windows are optional and specific to open-sided broilers", () => {
  const feed = taskDefaults(options).find(t => t.id === "feeding-plan")!;
  expect(feed.selected).toBe(false);
  expect(feed.guidance).toMatchObject({ kind: "cooler_feeding_windows", beforeLocal: "11:00", afterLocal: "16:00" });
  expect(taskDefaults({ ...options, housing: "controlled" }).some(t => t.id === "feeding-plan")).toBe(false);
  expect(taskDefaults({ ...options, timingMode: "farmer" }).every(t => t.guidance === null)).toBe(true);
});
test("misting is unavailable without equipment and optional with condition checks", () => {
  expect(taskDefaults({ ...options, hasMistingEquipment: false }).some(t => t.id === "misting")).toBe(false);
  const mist = taskDefaults(options).find(t => t.id === "misting")!;
  expect(mist.selected).toBe(false);
  expect(mist.condition).toMatch(/humidity and airflow/);
  expect(mist.condition).toMatch(/75%/);
});
test("source suggestions cannot be saved without farmer times and confirmation", () => {
  expect(() => confirmTaskSchedule(taskDefaults(options), false)).toThrow(/confirm/);
  expect(() => confirmTaskSchedule(taskDefaults(options), true)).toThrow(/valid local time/);
});
test("farmer can edit, remove and add custom tasks, with deadlines sorted for the runner", () => {
  const drafts = taskDefaults(options);
  drafts[0].selected = false;
  drafts[1].label = "Check my house's fans";
  drafts[1].deadlineLocal = "09:30";
  drafts.push({ id: "custom", label: "Call the farm manager", deadlineLocal: "07:15", selected: true, sourceIds: [], guidance: null, condition: null });
  expect(confirmTaskSchedule(drafts, true)).toEqual([
    { label: "Call the farm manager", deadlineLocal: "07:15", position: 0 },
    { label: "Check my house's fans", deadlineLocal: "09:30", position: 1, templateId:"ventilation" },
  ]);
});
test.each(["24:00", "09:60", "8:00", "", null])("rejects invalid or missing local time %s", deadlineLocal => {
  const drafts = taskDefaults({ ...options, hasMistingEquipment: false });
  drafts[0].deadlineLocal = deadlineLocal;
  drafts[1].deadlineLocal = "09:00";
  expect(() => confirmTaskSchedule(drafts, true)).toThrow();
});
test("rejects an empty schedule and empty task label", () => {
  expect(() => confirmTaskSchedule([], true)).toThrow(/at least one/);
  const drafts: TaskDraft[] = [{ id: "custom", label: " ", deadlineLocal: "08:00", selected: true, sourceIds: [], guidance: null, condition: null }];
  expect(() => confirmTaskSchedule(drafts, true)).toThrow(/labels/);
});
