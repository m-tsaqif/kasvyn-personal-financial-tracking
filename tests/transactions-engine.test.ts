import { describe, expect, it } from "vitest";
import {
  applyEnabledRulesToTransaction,
  buildTransactionFingerprint,
  normalizeTags,
  validateTransactionInput,
} from "../src/lib/transactions-engine";
import { STARTER_CATEGORIES, type RuleRecord } from "../src/lib/types";

describe("transactions-engine", () => {
  it("computes the exact duplicate fingerprint format specified in Section 4.4", () => {
    const fp = buildTransactionFingerprint({
      date: "2026-06-15",
      merchant: "  Spotify Premium  ",
      amount: 54990,
      account: " Everyday Visa ",
    });
    expect(fp).toBe("2026-06-15|spotify premium|54990.00|everyday visa");
  });

  it("normalizes tags by trimming, removing blanks, and deduplicating case-insensitively", () => {
    expect(normalizeTags(["  Work ", "", "work", "Tax", "  ", "TAX"])).toEqual([
      "Work",
      "Tax",
    ]);
  });

  it("validates transactions strictly and rejects invalid dates or non-positive amounts", () => {
    expect(
      validateTransactionInput({
        date: "2026-02-30",
        merchant: "Store",
        amount: 100,
        type: "expense",
      }).valid
    ).toBe(false);

    expect(
      validateTransactionInput({
        date: "2026-06-01",
        merchant: "Store",
        amount: 0,
        type: "expense",
      }).valid
    ).toBe(false);

    const ok = validateTransactionInput({
      date: "2026-06-01",
      merchant: "  Coffee Shop ",
      amount: 45000,
      type: "expense",
      tags: ["Daily", "daily"],
    });
    expect(ok.valid).toBe(true);
    if (ok.valid) {
      expect(ok.data.merchant).toBe("Coffee Shop");
      expect(ok.data.category).toBe("Needs review");
      expect(ok.data.tags).toEqual(["Daily"]);
    }
  });

  it("applies enabled rules without mutating fingerprint identity", () => {
    const rules: RuleRecord[] = [
      {
        id: "r1",
        whenText: 'merchant contains "Spotify"',
        thenText: "category Subscriptions and tag Streaming",
        enabled: true,
        createdAt: "2026-01-01T00:00:00Z",
      },
      {
        id: "r2",
        whenText: 'merchant contains "Spotify"',
        thenText: "category Entertainment",
        enabled: false,
        createdAt: "2026-01-02T00:00:00Z",
      },
    ];

    const check = validateTransactionInput({
      date: "2026-05-01",
      merchant: "Spotify Family",
      amount: 86900,
      type: "expense",
      account: "Main Checking",
    });
    expect(check.valid).toBe(true);
    if (!check.valid) return;

    const fpBefore = buildTransactionFingerprint(check.data);
    const enriched = applyEnabledRulesToTransaction(
      check.data,
      rules,
      STARTER_CATEGORIES
    );
    const fpAfter = buildTransactionFingerprint(enriched);

    expect(enriched.category).toBe("Subscriptions");
    expect(enriched.tags).toEqual(["Streaming"]);
    expect(fpAfter).toBe(fpBefore);
  });
});
