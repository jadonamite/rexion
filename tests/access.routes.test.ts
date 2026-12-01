import { beforeEach, expect, test, vi } from "vitest";
const mocks = vi.hoisted(() => ({ houseBySlug: vi.fn(), openHouse: vi.fn() }));
vi.mock("../src/db/queries", () => ({ clientHash: () => "c".repeat(64), makeDatabase: () => ({ houseBySlug: mocks.houseBySlug, openHouse: mocks.openHouse }) }));
import { GET } from "../src/app/api/h/[slug]/route";
import { POST } from "../src/app/api/h/[slug]/open/route";

const ctx = (slug: string) => ({ params: Promise.resolve({ slug }) });
const open = (slug: string, pin: unknown) => POST(new Request("http://x", { method: "POST", body: JSON.stringify({ pin }) }), ctx(slug));
beforeEach(() => { vi.clearAllMocks(); Object.assign(process.env, { DATABASE_URL: "postgresql://unused.invalid/x", CLIENT_HASH_SECRET: "s".repeat(32) }); });

test("the public lookup returns only the display name", async () => {
  mocks.houseBySlug.mockResolvedValue({ id: "secret-id", name: "Ade Poultry" });
  expect(await (await GET(new Request("http://x"), ctx("ade-poultry"))).json()).toEqual({ name: "Ade Poultry" });
  mocks.houseBySlug.mockResolvedValue(null);
  expect((await GET(new Request("http://x"), ctx("nobody-here"))).status).toBe(404);
  expect((await GET(new Request("http://x"), ctx("../etc"))).status).toBe(404);
});
test("opening checks the PIN shape first, then maps wrong and locked", async () => {
  for (const pin of ["123", "12345", 1234, "abcd"]) expect((await open("ade-poultry", pin)).status).toBe(400);
  expect(mocks.openHouse).not.toHaveBeenCalled();
  mocks.openHouse.mockResolvedValue({ ok: false, locked: false });
  expect((await open("ade-poultry", "0000")).status).toBe(401);
  mocks.openHouse.mockResolvedValue({ ok: false, locked: true });
  expect((await open("ade-poultry", "0000")).status).toBe(429);
  mocks.openHouse.mockResolvedValue({ ok: true, id: "h1", name: "Ade Poultry", token: "t".repeat(48) });
  expect(await (await open("ade-poultry", "0427")).json()).toEqual({ id: "h1", name: "Ade Poultry", token: "t".repeat(48) });
});
