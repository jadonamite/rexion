import { afterEach, describe, expect, it, vi, test } from "vitest";
import { makeTelegraph, type TelegraphConfig } from "../src/telegraph/client";

const config: TelegraphConfig = {
  baseUrl: "https://telegraph.example",
  privateKey: `0x${"11".repeat(32)}`,
  rail: "escrow",
  escrowNetwork: "eip155:11155111",
  exactNetwork: "eip155:11155111",
  exactAsset: `0x${"22".repeat(20)}`,
  maxPerCall: 10_000n,
};

afterEach(() => vi.unstubAllGlobals());

describe("Telegraph escrow refusals", () => {
  it.each([
    {
      label: "no matching escrow offer",
      challenge: { accepts: [{ scheme: "exact", network: "eip155:11155111" }] },
      reason: "no matching escrow offer",
    },
    {
      label: "a malformed challenge",
      challenge: null,
      reason: "no matching escrow offer",
    },
    {
      label: "an offer above the per-call cap",
      challenge: {
        accepts: [{
          scheme: "escrow",
          network: "eip155:11155111",
          payTo: "0x0000000000000000000000000000000000000001",
          extra: { message: "Amount: 10001 uUSDC" },
        }],
      },
      reason: "price above per-call cap",
    },
  ])("returns the challenge and refusal reason for $label", async ({ challenge, reason }) => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(challenge), { status: 402 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await makeTelegraph(config).askMiner("miner/one", { intent: "weather" });

    expect(result.status).toBe(402);
    expect(result.body).toEqual(challenge);
    expect(result.refused).toMatchObject({ reason });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("a per-call limit below the configured cap refuses an offer above the reservation", async () => {
    const challenge = { accepts: [{ scheme: "escrow", network: "eip155:11155111", payTo: "0x0000000000000000000000000000000000000001", extra: { message: "Amount: 9000 uUSDC" } }] };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(challenge), { status: 402 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await makeTelegraph(config).askMiner("miner/one", { intent: "weather" }, "escrow", 8000n);
    expect(result.refused).toMatchObject({ reason: "price above per-call cap", value: "9000" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
