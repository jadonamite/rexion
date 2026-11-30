import { wrapFetchWithPaymentFromConfig, decodePaymentResponseHeader } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";

export type Rail = "escrow" | "exact";

export type AskResult = {
  status: number;
  body: unknown;
  receipt: unknown;
  requestBody: Record<string, unknown>;
  minerId: string;
  rail: Rail;
  refused?: unknown;
};

export type TelegraphConfig = {
  baseUrl: string;
  privateKey: `0x${string}`;
  rail: Rail;
  escrowNetwork: `${string}:${string}`;
  exactNetwork: `${string}:${string}`;
  exactAsset: string;
  maxPerCall: bigint;
};

export { paymentConfig as configFromEnv } from "../config";

type Accept = { scheme: string; network: string; payTo: string; amount?: string; extra?: Record<string, string> };

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

function parseHeaderJson(h: string | null): unknown {
  if (!h) return null;
  try {
    return JSON.parse(Buffer.from(h, "base64").toString("utf8"));
  } catch {
    try {
      return decodePaymentResponseHeader(h);
    } catch {
      return h;
    }
  }
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function makeTelegraph(cfg: TelegraphConfig) {
  const account = privateKeyToAccount(cfg.privateKey);
  const exactFetches = new Map<bigint, typeof fetch>();
  const exactFetch = (limit: bigint) => {
    if (!exactFetches.has(limit)) exactFetches.set(limit, wrapFetchWithPaymentFromConfig(fetch, {
      schemes: [{ network: cfg.exactNetwork, client: new ExactEvmScheme(account) }],
      spendControls: {
        allowedAssets: [{ network: cfg.exactNetwork, asset: cfg.exactAsset, maxAmountPerPayment: limit.toString() }],
      },
    } as Parameters<typeof wrapFetchWithPaymentFromConfig>[1]));
    return exactFetches.get(limit)!;
  };

  const post = (url: string, body: string, headers: Record<string, string> = {}) =>
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body });

  // Escrow rail: read the 402 challenge, sign its message template, resend with X-PAYMENT.
  async function askEscrow(url: string, body: string, limit: bigint): Promise<{ res: Response; body?: unknown; refused?: unknown }> {
    const first = await post(url, body);
    if (first.status !== 402) return { res: first };
    const challenge = (await readBody(first)) as { accepts?: Accept[] } | null;
    const accepts = Array.isArray(challenge?.accepts) ? challenge.accepts : [];
    const accept = accepts.find((a) => a?.scheme === "escrow" && a?.network === cfg.escrowNetwork);
    if (!accept?.extra?.message) return { res: first, body: challenge, refused: { reason: "no matching escrow offer" } };
    const template = accept.extra.message;
    const value = template.match(/Amount:\s*(\d+)\s*uUSDC/)?.[1];
    if (!value || BigInt(value) > limit) {
      return { res: first, body: challenge, refused: { reason: "price above per-call cap", value } };
    }
    const now = Math.floor(Date.now() / 1000);
    const authorization = {
      from: account.address.toLowerCase(),
      to: accept.payTo,
      value,
      validAfter: String(now - 5),
      validBefore: String(now + 100),
      nonce: crypto.randomUUID(),
    };
    const message = template
      .replace("{from}", authorization.from)
      .replace("{nonce}", authorization.nonce)
      .replace("{validAfter}", authorization.validAfter)
      .replace("{validBefore}", authorization.validBefore);
    const signature = await account.signMessage({ message });
    const payment = b64(
      JSON.stringify({ x402Version: 2, scheme: "escrow", network: accept.network, payload: { signature, authorization } }),
    );
    return { res: await post(url, body, { "X-PAYMENT": payment }) };
  }

  // maxAmount is the reservation for this call; the client never pays above it or the configured per-call cap.
  async function askMiner(minerId: string, requestBody: Record<string, unknown>, rail: Rail = cfg.rail, maxAmount: bigint = cfg.maxPerCall): Promise<AskResult> {
    const limit = maxAmount < cfg.maxPerCall ? maxAmount : cfg.maxPerCall;
    if (limit <= 0n) throw new Error("Invalid payment limit");
    const url = `${cfg.baseUrl}/engine/v1/ask/${encodeURIComponent(minerId)}`;
    const body = JSON.stringify(requestBody);
    const escrow = rail === "escrow" ? await askEscrow(url, body, limit) : undefined;
    const res = escrow?.res ?? await exactFetch(limit)(url, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    const receipt = parseHeaderJson(res.headers.get("x-payment-response") ?? res.headers.get("payment-response"));
    const responseBody = escrow && "body" in escrow ? escrow.body : await readBody(res);
    return { status: res.status, body: responseBody, receipt, requestBody, minerId, rail, refused: escrow?.refused };
  }

  return { address: account.address, askMiner };
}
