import { beforeEach, expect, test, vi } from "vitest";
const mocks = vi.hoisted(() => ({ due: vi.fn(), run: vi.fn(), grade: vi.fn() }));
vi.mock("../src/db/queries", () => ({ makeDatabase: () => ({ housesDueForRun: mocks.due, store: {}, gradeStore: {} }) }));
vi.mock("../src/core/run", () => ({ runHouse: mocks.run }));
vi.mock("../src/core/grading", () => ({ gradeDue: mocks.grade }));
import { GET as daily } from "../src/app/api/cron/daily/route";
import { GET as grade } from "../src/app/api/cron/grade/route";

const secret = "c".repeat(64);
const env = { DATABASE_URL: "postgresql://unused.invalid/x", TELEGRAPH_BASE_URL: "https://example.invalid", AGENT_PRIVATE_KEY: `0x${"1".repeat(64)}`, PAY_NETWORK: "eip155:84532", PAY_ASSET: `0x${"1".repeat(40)}`, PAY_MAX_PER_CALL: "10000" };
const call = (route: typeof daily, auth?: string) => route(new Request("http://localhost/api/cron", auth ? { headers: { authorization: auth } } : {}));
beforeEach(() => { Object.assign(process.env, env, { CRON_SECRET: secret }); vi.clearAllMocks(); });

test("without a configured secret the routes refuse to run", async () => {
  delete process.env.CRON_SECRET;
  expect((await call(daily, `Bearer ${secret}`)).status).toBe(503);
  expect((await call(grade, `Bearer ${secret}`)).status).toBe(503);
});
test("a wrong or missing secret never reaches the database", async () => {
  for (const auth of [undefined, "Bearer wrong", `Bearer ${secret}x`, secret]) {
    expect((await call(daily, auth)).status).toBe(401);
    expect((await call(grade, auth)).status).toBe(401);
  }
  expect(mocks.due).not.toHaveBeenCalled();
  expect(mocks.grade).not.toHaveBeenCalled();
});
test("the daily route runs every due house for tomorrow in Lagos and reports counts only", async () => {
  mocks.due.mockResolvedValue([{ id: "a" }, { id: "b" }, { id: "c" }]);
  mocks.run.mockResolvedValueOnce({ result: "quiet" }).mockResolvedValueOnce({ result: "heat_job" }).mockResolvedValueOnce({ result: "quiet" });
  const res = await call(daily, `Bearer ${secret}`);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ houses: 3, results: { quiet: 2, heat_job: 1 } });
  expect(mocks.due.mock.calls[0][0]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});
test("the grade route returns the grading summary", async () => {
  mocks.grade.mockResolvedValue({ due: 1, graded: 1, observationsBought: 1, unobserved: 0, stopped: null });
  const res = await call(grade, `Bearer ${secret}`);
  expect(await res.json()).toMatchObject({ graded: 1 });
});
