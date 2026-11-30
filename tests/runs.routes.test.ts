import { beforeEach, expect, test, vi } from "vitest";
const mocks = vi.hoisted(() => ({ settings: vi.fn(), runs: vi.fn(), detail: vi.fn() }));
vi.mock("../src/db/queries", () => ({ makeDatabase: () => ({ houseSettingsForToken: mocks.settings, houseRuns: mocks.runs, runDetails: mocks.detail }) }));
import { GET as list } from "../src/app/api/houses/[id]/runs/route";
import { GET as detail } from "../src/app/api/houses/[id]/runs/[runId]/route";

const id = "00000000-0000-4000-8000-000000000000", runId = "00000000-0000-4000-8000-000000000001";
const auth = { authorization: `Bearer ${"a".repeat(48)}` };
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(process.env, { DATABASE_URL: "postgresql://unused.invalid/x", TELEGRAPH_BASE_URL: "https://node.example", AGENT_PRIVATE_KEY: `0x${"1".repeat(64)}`, PAY_NETWORK: "eip155:84532", PAY_ASSET: `0x${"1".repeat(40)}`, PAY_MAX_PER_CALL: "10000" });
});
test("history and detail need the house capability before any read", async () => {
  expect((await list(new Request("http://x"), { params: Promise.resolve({ id }) })).status).toBe(401);
  expect((await detail(new Request("http://x"), { params: Promise.resolve({ id, runId }) })).status).toBe(401);
  mocks.settings.mockResolvedValue(null);
  expect((await detail(new Request("http://x", { headers: auth }), { params: Promise.resolve({ id, runId }) })).status).toBe(401);
  expect(mocks.detail).not.toHaveBeenCalled();
});
test("detail hides the operator id and links each signal", async () => {
  mocks.settings.mockResolvedValue({ id });
  mocks.detail.mockResolvedValue({ id: runId, house_snapshot: { town: "kano", operatorId: "private" }, purchases: [{ signal_hash: "0xabc" }, { signal_hash: null }], reservations: [] });
  const body = await (await detail(new Request("http://x", { headers: auth }), { params: Promise.resolve({ id, runId }) })).json();
  expect(body.house_snapshot).toEqual({ town: "kano" });
  expect(body.purchases.map((p: { signal_url: string | null }) => p.signal_url)).toEqual(["https://node.example/engine/v1/signal/0xabc", null]);
});
