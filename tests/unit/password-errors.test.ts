import { describe, expect, it } from "vitest";
import { isWeakPassword, weakPasswordMessage } from "@/lib/auth/password-errors";

describe("weak password messages", () => {
  it("recognises only Supabase's weak_password code", () => {
    expect(isWeakPassword({ code: "weak_password" })).toBe(true);
    expect(isWeakPassword({ code: "same_password" })).toBe(false);
    expect(isWeakPassword(null)).toBe(false);
  });
  it("explains a breached password", () => {
    expect(weakPasswordMessage({ code: "weak_password", reasons: ["pwned"] })).toMatch(/data breach/);
  });
  it("explains a short password", () => {
    expect(weakPasswordMessage({ code: "weak_password", reasons: ["length"] })).toMatch(/too short/);
  });
  it("falls back to a general hint", () => {
    expect(weakPasswordMessage({ code: "weak_password" })).toMatch(/stronger password/);
  });
});
