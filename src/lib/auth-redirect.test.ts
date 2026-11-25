import { describe, expect, it } from "vitest";
import { safeNextPath } from "./auth-redirect";
import { emailSchema, passwordSchema } from "./schemas";

describe("safeNextPath", () => {
  it("keeps same-site paths", () => {
    expect(safeNextPath("/account?confirmed=1")).toBe("/account?confirmed=1");
    expect(safeNextPath("/r/ABCD2345")).toBe("/r/ABCD2345");
  });

  it("rejects anything that could leave the site", () => {
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", ""]) {
      expect(safeNextPath(bad, "/fallback")).toBe("/fallback");
    }
    expect(safeNextPath(null)).toBe("/");
  });
});

describe("account schemas", () => {
  it("normalizes email", () => {
    expect(emailSchema.parse("  Priya@Example.COM ")).toBe("priya@example.com");
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);
    expect(emailSchema.safeParse("").success).toBe(false);
  });

  it("enforces password length", () => {
    expect(passwordSchema.safeParse("short").success).toBe(false);
    expect(passwordSchema.safeParse("long enough").success).toBe(true);
    expect(passwordSchema.safeParse("x".repeat(73)).success).toBe(false);
  });
});
