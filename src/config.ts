import type { TelegraphConfig } from "./telegraph/client";

type Env = Record<string, string | undefined>;
export function paymentConfig(env: Env = process.env): TelegraphConfig {
  const need = (key: string) => {
    if (!env[key]) throw new Error(`Missing configuration: ${key}`);
    return env[key]!;
  };
  const rail = env.PAY_RAIL ?? "escrow";
  if (rail !== "escrow" && rail !== "exact") throw new Error("Invalid PAY_RAIL");
  const baseUrl = new URL(need("TELEGRAPH_BASE_URL"));
  if (baseUrl.protocol !== "https:") throw new Error("TELEGRAPH_BASE_URL must use HTTPS");
  const privateKey = need("AGENT_PRIVATE_KEY");
  if (!/^0x[0-9a-f]{64}$/i.test(privateKey)) throw new Error("Invalid AGENT_PRIVATE_KEY");
  const max = need("PAY_MAX_PER_CALL");
  if (!/^[1-9][0-9]*$/.test(max)) throw new Error("Invalid PAY_MAX_PER_CALL");
  const network = (key: string, fallback?: string) => {
    const value = env[key] ?? fallback ?? need(key);
    if (!/^eip155:[1-9][0-9]*$/.test(value)) throw new Error(`Invalid ${key}`);
    return value as `${string}:${string}`;
  };
  const exactAsset = need("PAY_ASSET");
  if (!/^0x[0-9a-f]{40}$/i.test(exactAsset)) throw new Error("Invalid PAY_ASSET");
  return { baseUrl: baseUrl.toString().replace(/\/$/, ""), privateKey: privateKey as `0x${string}`, rail,
    escrowNetwork: network("ESCROW_NETWORK", "eip155:11155111"), exactNetwork: network("PAY_NETWORK"), exactAsset, maxPerCall: BigInt(max) };
}

export function databaseUrl(env: Env = process.env): string {
  if (!env.DATABASE_URL) throw new Error("Missing configuration: DATABASE_URL");
  return env.DATABASE_URL;
}

// Keys the network-address hash used for creation throttling and authenticates the scheduler.
function secret(env: Env, key: string): string {
  const value = env[key];
  if (!value || value.length < 32) throw new Error(`Missing configuration: ${key} (at least 32 characters)`);
  return value;
}
export const clientHashSecret = (env: Env = process.env) => secret(env, "CLIENT_HASH_SECRET");
export const cronSecret = (env: Env = process.env) => secret(env, "CRON_SECRET");

// Key for turning speech into text and reading it into setup fields.
export function groqKey(env: Env = process.env): string {
  if (!env.GROQ_API_KEY) throw new Error("Missing configuration: GROQ_API_KEY");
  return env.GROQ_API_KEY;
}

// Keys that sign phone notifications. Without them, notifications are off.
export function vapidKeys(env: Env = process.env): { publicKey: string; privateKey: string; subject: string } | null {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null;
  return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT || "https://rexion.namite.xyz" };
}
