import { describe, expect, it } from "vitest";
import {
  generateResetToken,
  hashPassword,
  verifyOwnerCredentials,
  verifyPasswordHash,
  verifyResetTokenHash,
} from "../src/lib/auth";

describe("auth password hashing & reset tokens", () => {
  it("uses colon separators (no $ characters) so Next.js dotenv-expand never strips the hash", () => {
    const hash = hashPassword("MyStrongPass123!");
    expect(hash.includes("$")).toBe(false);
    expect(hash.split(":")).toHaveLength(3);
    expect(verifyPasswordHash("MyStrongPass123!", hash)).toBe(true);
    expect(verifyPasswordHash("WrongPassword", hash)).toBe(false);
  });

  it("still verifies legacy dollar-separated scrypt hashes", () => {
    const colonHash = hashPassword("LegacyPass999");
    const legacyHash = colonHash.replace(/:/g, "$");
    expect(verifyPasswordHash("LegacyPass999", legacyHash)).toBe(true);
  });

  it("generates and validates SHA-256 hashed one-time password reset tokens", () => {
    const { rawToken, tokenHash } = generateResetToken();
    expect(rawToken).not.toBe(tokenHash);
    expect(verifyResetTokenHash(rawToken, tokenHash)).toBe(true);
    expect(verifyResetTokenHash(`${rawToken}x`, tokenHash)).toBe(false);
  });

  it("prefers DB override hash over env OWNER_PASSWORD_HASH after password reset", () => {
    const prevEmail = process.env.OWNER_EMAIL;
    const prevHash = process.env.OWNER_PASSWORD_HASH;
    try {
      process.env.OWNER_EMAIL = "owner@example.com";
      process.env.OWNER_PASSWORD_HASH = hashPassword("OldPassword123!");
      const newOverride = hashPassword("BrandNewPass456!");

      expect(verifyOwnerCredentials("owner@example.com", "OldPassword123!")).toBe(true);
      expect(
        verifyOwnerCredentials("owner@example.com", "OldPassword123!", newOverride)
      ).toBe(false);
      expect(
        verifyOwnerCredentials("owner@example.com", "BrandNewPass456!", newOverride)
      ).toBe(true);
    } finally {
      process.env.OWNER_EMAIL = prevEmail;
      process.env.OWNER_PASSWORD_HASH = prevHash;
    }
  });
});
