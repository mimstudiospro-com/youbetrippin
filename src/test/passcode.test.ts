import { describe, expect, it } from "vitest";
import { isUsablePasscode, sha256Hex } from "../lib/passcode";

describe("sha256Hex", () => {
  it("hashes the empty string to the known vector", async () => {
    await expect(sha256Hex("")).resolves.toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("hashes 'abc' to the known vector", async () => {
    await expect(sha256Hex("abc")).resolves.toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("returns a 64-char lowercase hex string", async () => {
    const hash = await sha256Hex("Fortlandia");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("is deterministic and sensitive to case and whitespace", async () => {
    const a = await sha256Hex("RoadTrip2027");
    const b = await sha256Hex("RoadTrip2027");
    const c = await sha256Hex("roadtrip2027");
    const d = await sha256Hex("RoadTrip2027 ");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).not.toBe(d);
  });
});

describe("isUsablePasscode", () => {
  it("rejects empty and blank codes", () => {
    expect(isUsablePasscode("")).toBe(false);
    expect(isUsablePasscode("   ")).toBe(false);
  });

  it("accepts a non-blank code", () => {
    expect(isUsablePasscode("road-trip-2027")).toBe(true);
  });
});
