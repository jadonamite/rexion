import { expect, test } from "vitest";
import { cleanJob, cleanSetup } from "../src/core/voice";

test("spoken setup keeps only values the form accepts", () => {
  const s = cleanSetup({ name: "mama bisi poultry", town: "Ibadan", houseType: "open_sided", thresholdC: 35, leadHours: "6",
    jobs: [{ kind: "water", label: "fill the drinkers", time: "6:00" }, { kind: "cooking", label: "check diesel", time: "25:00" }, { label: "" }] });
  expect(s).toEqual({ name: "Mama Bisi Poultry", town: "ibadan", houseType: "open_sided", thresholdC: 35, leadHours: 6, rainOn: null, coldBelowC: null,
    jobs: [{ kind: "water", label: "Fill the drinkers", time: "06:00", when: "heat" }, { kind: "other", label: "Check diesel", time: null, when: "heat" }] });
});
test("anything unclear is left empty", () => {
  expect(cleanSetup({ town: "Lisbon", houseType: "barn", thresholdC: 90, leadHours: 40, jobs: "water" }))
    .toEqual({ name: null, town: null, houseType: null, thresholdC: null, leadHours: null, rainOn: null, coldBelowC: null, jobs: [] });
  expect(cleanSetup(null).jobs).toEqual([]);
  expect(cleanJob({ label: "check the generator", time: "5:30" })).toEqual({ label: "Check the generator", time: "05:30", when: "heat" });
  expect(cleanJob({ time: "05:30" })).toEqual({ label: null, time: "05:30", when: "heat" });
  expect(cleanJob({ label: "cover the feed", time: "7:00", when: "rain" }).when).toBe("rain");
  expect(cleanJob({ label: "x", when: "flood" }).when).toBe("heat");
});
test("spoken rain and cold settings", () => {
  const s = cleanSetup({ rainOn: true, coldBelowC: "17", jobs: [{ kind: "other", label: "cover the feed", time: "07:00", when: "rain" }] });
  expect(s).toMatchObject({ rainOn: true, coldBelowC: 17, jobs: [{ when: "rain" }] });
  expect(cleanSetup({ rainOn: "yes", coldBelowC: 50 })).toMatchObject({ rainOn: null, coldBelowC: null });
});

test("a spoken change keeps only edits that point at a real job", async () => {
  const { cleanChange } = await import("../src/core/voice");
  const c = cleanChange({ thresholdC: 35, town: "Akure", jobs: [
    { index: 0, time: "5:00" }, { index: null, label: "check the generator diesel", time: "05:30" },
    { index: 9, time: "06:00" }, { index: 1, remove: true }, { index: null, remove: true, label: "x" }, { index: 0 },
  ] }, 2);
  expect(c.thresholdC).toBe(35);
  expect(c.town).toBe("akure");
  expect(c.jobs).toEqual([
    { index: 0, remove: false, label: null, time: "05:00", how: null },
    { index: null, remove: false, label: "Check the generator diesel", time: "05:30", how: null },
    { index: null, remove: false, label: null, time: "06:00", how: null },
    { index: 1, remove: true, label: null, time: null, how: null },
  ].filter((j) => j.index !== null || j.label));
});

test("a town name bent by speech recognition snaps to the town after in, at or near", async () => {
  const { snapTown } = await import("../src/core/voice");
  expect(snapTown("My farm is Oyni Po 3 in Ilarin. It is open-sided.")).toBe("My farm is Oyni Po 3 in Ilorin. It is open-sided.");
  expect(snapTown("we are near Abeokutta")).toBe("we are near Abeokuta");
  expect(snapTown("Mama Maria Poultry in Ilorin")).toBe("Mama Maria Poultry in Ilorin");
  expect(snapTown("Maria Poultry, warn me at 35 degrees")).toBe("Maria Poultry, warn me at 35 degrees");
  expect(snapTown("fill the drinkers in the morning")).toBe("fill the drinkers in the morning");
  expect(snapTown("my farm is in Lisbon")).toBe("my farm is in Lisbon");
});
