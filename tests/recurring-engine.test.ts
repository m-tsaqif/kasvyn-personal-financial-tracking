import { describe, expect, it } from "vitest";
import {
  computeNextExpectedDate,
  detectRecurringAndSubscriptions,
  normalizeMerchantForPattern,
  toMonthlyEquivalent,
} from "../src/lib/recurring-engine";
import type { TransactionRecord } from "../src/lib/types";

function makeTx(
  id: string,
  date: string,
  merchant: string,
  amount: number,
  category = "Other",
  tags: string[] = []
): TransactionRecord {
  return {
    id,
    date,
    merchant,
    category,
    amount,
    type: "expense",
    account: "Main Checking",
    tags,
    receipt: false,
    source: "csv",
    fingerprint: `${date}|${merchant.toLowerCase()}|${amount.toFixed(2)}|main checking`,
    createdAt: `${date}T00:00:00.000Z`,
  };
}

describe("recurring-engine", () => {
  it("normalizes merchants by removing punctuation, terminal #digits, and long ref numbers", () => {
    expect(normalizeMerchantForPattern("Netflix.com #49281")).toBe("netflix com");
    expect(
      normalizeMerchantForPattern("PLN ELECTRIC BILL REF 987654321")
    ).toBe("pln electric bill ref");
  });

  it("computes calendar-aware next dates and monthly equivalents accurately", () => {
    expect(computeNextExpectedDate("2026-01-31", "monthly", 31)).toBe(
      "2026-02-28"
    );
    expect(computeNextExpectedDate("2026-03-10", "weekly")).toBe("2026-03-17");
    expect(toMonthlyEquivalent(120000, "annual")).toBe(10000);
    expect(toMonthlyEquivalent(300000, "quarterly")).toBe(100000);
    expect(toMonthlyEquivalent(100, "weekly")).toBe(433.33);
    expect(toMonthlyEquivalent(100, "biweekly")).toBe(216.67);
  });

  it("detects high-confidence monthly subscriptions and recurring bills while rejecting routine weekly groceries", () => {
    const txs: TransactionRecord[] = [
      // Subscription (3 monthly Spotify charges, high confidence)
      makeTx("s1", "2026-01-15", "Spotify #1001", 55000, "Subscriptions"),
      makeTx("s2", "2026-02-15", "Spotify #1002", 55000, "Subscriptions"),
      makeTx("s3", "2026-03-15", "Spotify #1003", 55000, "Subscriptions"),

      // Recurring bill (2 monthly internet bills -> Likely confidence)
      makeTx("r1", "2026-02-05", "Biznet Internet", 375000, "Utilities"),
      makeTx("r2", "2026-03-05", "Biznet Internet", 390000, "Utilities"),

      // Routine weekly groceries (NO hint, weekly -> MUST be rejected per Section 9.5)
      makeTx("g1", "2026-03-01", "Superindo Market", 210000, "Groceries"),
      makeTx("g2", "2026-03-08", "Superindo Market", 215000, "Groceries"),
      makeTx("g3", "2026-03-15", "Superindo Market", 212000, "Groceries"),
      makeTx("g4", "2026-03-22", "Superindo Market", 211000, "Groceries"),

      // No-hint merchant with 3 stable monthly charges <= 3% variation -> allowed
      makeTx("u1", "2026-01-20", "Studio CoWorking", 500000, "Other"),
      makeTx("u2", "2026-02-20", "Studio CoWorking", 500000, "Other"),
      makeTx("u3", "2026-03-20", "Studio CoWorking", 500000, "Other"),
    ];

    const res = detectRecurringAndSubscriptions({
      transactions: txs,
      dismissedPatterns: [],
      confirmedRecurring: [],
      confirmedSubscriptions: [],
    });

    const spotify = res.subscriptions.find((s) =>
      s.normalizedMerchant.includes("spotify")
    );
    expect(spotify).toBeDefined();
    expect(spotify?.confidence).toBe("high");
    expect(spotify?.cadence).toBe("monthly");
    expect(spotify?.nextExpectedDate).toBe("2026-04-15");

    const internet = res.recurring.find((r) =>
      r.normalizedMerchant.includes("internet")
    );
    expect(internet).toBeDefined();
    expect(internet?.confidence).toBe("likely");

    // Weekly groceries must NOT be suggested
    expect(
      res.all.some((c) => c.normalizedMerchant.includes("superindo"))
    ).toBe(false);
  });

  it("hides dismissed patterns and confirmed items to prevent double counting", () => {
    const txs: TransactionRecord[] = [
      makeTx("s1", "2026-01-10", "Netflix", 186000, "Subscriptions"),
      makeTx("s2", "2026-02-10", "Netflix", 186000, "Subscriptions"),
    ];

    const initial = detectRecurringAndSubscriptions({
      transactions: txs,
      dismissedPatterns: [],
      confirmedRecurring: [],
      confirmedSubscriptions: [],
    });
    expect(initial.subscriptions).toHaveLength(1);

    const dismissed = detectRecurringAndSubscriptions({
      transactions: txs,
      dismissedPatterns: [initial.subscriptions[0].patternKey],
      confirmedRecurring: [],
      confirmedSubscriptions: [],
    });
    expect(dismissed.subscriptions).toHaveLength(0);
  });
});
