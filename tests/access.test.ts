import { expect, test } from "vitest";
import { hashPin, readAccess, slugify, validSlug, verifyPin } from "../src/core/access";

test("house names become readable link names", () => {
  expect(slugify("Ade’s Poultry, Kano")).toBe("ades-poultry-kano");
  expect(slugify("  Ọlá Farms  ")).toBe("ola-farms");
  expect(validSlug("ades-poultry-kano")).toBe(true);
  expect(validSlug("a")).toBe(false);
  expect(validSlug("-bad")).toBe(false);
});
test("name and PIN are checked before anything is saved", () => {
  expect(readAccess({ name: "Ade Poultry", pin: "0427" })).toEqual({ name: "Ade Poultry", slug: "ade-poultry", pin: "0427" });
  for (const bad of [{ name: "Ad", pin: "1234" }, { name: "Ade Poultry", pin: "123" }, { name: "Ade Poultry", pin: "12345" }, { name: "Ade Poultry", pin: 1234 }, { name: "!!!", pin: "1234" }, {}]) {
    expect(() => readAccess(bad)).toThrow();
  }
});
test("PINs are stored salted and only the right PIN matches", () => {
  const a = hashPin("0427"), b = hashPin("0427");
  expect(a).not.toBe(b);
  expect(a).not.toContain("0427");
  expect(verifyPin("0427", a)).toBe(true);
  expect(verifyPin("0428", a)).toBe(false);
  expect(verifyPin("04271", a)).toBe(false);
  expect(verifyPin("0427", "broken")).toBe(false);
});
