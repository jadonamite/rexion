import { beforeEach, expect, test, vi } from "vitest";
const mocks = vi.hoisted(() => ({ setTaskDone: vi.fn() }));
vi.mock("../src/db/queries", () => ({ makeDatabase: () => ({ setTaskDone: mocks.setTaskDone }) }));
import { DELETE, POST } from "../src/app/api/cards/[token]/tasks/[position]/route";

const token = "a".repeat(48);
const ctx = (t: string, p: string) => ({ params: Promise.resolve({ token: t, position: p }) });
beforeEach(() => { vi.clearAllMocks(); process.env.DATABASE_URL = "postgresql://unused.invalid/x"; });

test("rejects malformed tokens and positions before touching the database", async () => {
  for (const [t, p] of [["short", "0"], [token.toUpperCase(), "0"], [token, "-1"], [token, "20"], [token, "1.5"], [token, "x"]]) {
    expect((await POST(new Request("http://x"), ctx(t, p))).status).toBe(404);
  }
  expect(mocks.setTaskDone).not.toHaveBeenCalled();
});
test("ticks and unticks a job on an existing card", async () => {
  mocks.setTaskDone.mockResolvedValue(true);
  expect(await (await POST(new Request("http://x"), ctx(token, "1"))).json()).toEqual({ position: 1, done: true });
  expect(mocks.setTaskDone).toHaveBeenLastCalledWith(token, 1, true);
  expect(await (await DELETE(new Request("http://x"), ctx(token, "1"))).json()).toEqual({ position: 1, done: false });
  expect(mocks.setTaskDone).toHaveBeenLastCalledWith(token, 1, false);
});
test("unknown card or job is not found, database errors are not leaked", async () => {
  mocks.setTaskDone.mockResolvedValue(false);
  expect((await POST(new Request("http://x"), ctx(token, "3"))).status).toBe(404);
  mocks.setTaskDone.mockRejectedValue(new Error("db down"));
  const res = await POST(new Request("http://x"), ctx(token, "3"));
  expect(res.status).toBe(503);
  expect(JSON.stringify(await res.json())).not.toContain("db down");
});
