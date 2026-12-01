import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Getting back to a house by its name and a 4-digit PIN.
export class HouseAccessError extends Error {}
export class HouseNameTakenError extends Error {}

export const OPEN_FAILS_PER_HOUSE = 5;      // wrong PINs per house in OPEN_WINDOW_MIN before it locks
export const OPEN_FAILS_PER_CLIENT = 20;    // wrong PINs per device across houses per hour
export const OPEN_WINDOW_MIN = 15;

export { slugify, validSlug } from "./slug";
import { slugify, validSlug } from "./slug";

export function readAccess(input: unknown): { name: string; slug: string; pin: string } {
  const v = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const name = typeof v.name === "string" ? v.name.trim() : "";
  if (name.length < 3 || name.length > 40 || /[\u0000-\u001f\u007f]/.test(name)) throw new HouseAccessError("Give your house a name of 3 to 40 characters.");
  const slug = slugify(name);
  if (!validSlug(slug)) throw new HouseAccessError("Use letters or numbers in your house name.");
  if (typeof v.pin !== "string" || !/^\d{4}$/.test(v.pin)) throw new HouseAccessError("Choose a PIN of exactly 4 digits.");
  return { name, slug, pin: v.pin };
}

// Salted scrypt; stored as "salt:hash" in hex.
export function hashPin(pin: string): string {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(pin, salt, 32).toString("hex")}`;
}
export function verifyPin(pin: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash || !/^\d{4}$/.test(pin)) return false;
  const got = scryptSync(pin, Buffer.from(salt, "hex"), 32), want = Buffer.from(hash, "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}
