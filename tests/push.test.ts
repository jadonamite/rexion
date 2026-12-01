import { describe, expect, it } from "vitest";
import { pushMessages, readSubscription } from "../src/core/push";

const base = { place: "Ilorin", thresholdC: 34, houseUrl: "/h/oyin-poultry" };
describe("evening notifications", () => {
  it("tells the farmer and the workers on a hot day", () => {
    const m = pushMessages({ ...base, result: "heat_job", showTasks: true, cardToken: "a".repeat(48) });
    expect(m.farmer?.title).toBe("Hot day tomorrow in Ilorin");
    expect(m.farmer?.url).toBe("/h/oyin-poultry");
    expect(m.worker?.url).toBe(`/c/${"a".repeat(48)}`);
  });
  it("stays silent on a quiet night", () => {
    expect(pushMessages({ ...base, result: "quiet", showTasks: false, cardToken: null })).toEqual({ farmer: null, worker: null });
  });
  it("tells only the farmer when the forecasts disagree and nothing crosses", () => {
    const m = pushMessages({ ...base, result: "check_disagree", showTasks: false, cardToken: null });
    expect(m.farmer?.title).toBe("Check the weather");
    expect(m.worker).toBeNull();
  });
});
describe("rain and cold messages", () => {
  it("makes its own message on a night that is not hot", () => {
    const m = pushMessages({ ...base, result: "quiet", showTasks: false, cardToken: "b".repeat(48), conditions: { rain: "both" } });
    expect(m.farmer?.title).toBe("Rain tomorrow in Ilorin");
    expect(m.worker?.body).toBe("Rain is forecast in Ilorin. Open the cards to see what to do and by when.");
  });
  it("adds a line to the heat message", () => {
    const m = pushMessages({ ...base, result: "heat_job", showTasks: true, cardToken: "b".repeat(48), conditions: { cold: "one" } });
    expect(m.farmer?.title).toBe("Hot day tomorrow in Ilorin");
    expect(m.farmer?.body).toMatch(/A cold night is forecast too\.$/);
  });
});
describe("subscriptions", () => {
  it("accepts a browser subscription and refuses anything else", () => {
    const ok = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "BNc-x_1", auth: "tBH_q" } };
    expect(readSubscription(ok)).toEqual(ok);
    expect(readSubscription({ ...ok, endpoint: "http://evil.test/x" })).toBeNull();
    expect(readSubscription({ ...ok, keys: { p256dh: "<script>", auth: "x" } })).toBeNull();
    expect(readSubscription("nope")).toBeNull();
  });
});
