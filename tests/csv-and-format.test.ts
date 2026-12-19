import { describe, expect, it } from "vitest";
import {
  inspectCsvText,
  normalizeDateString,
  parseCsvWithMapping,
  parseLocalizedAmount,
} from "../src/lib/csv-parser";
import {
  computeNetWorthBreakdown,
  computePeriodMetrics,
  formatCurrency,
  getPeriodDateRange,
  resolveNetWorthItemAccount,
  resolveNetWorthItemCategory,
} from "../src/lib/format";
import {
  isAllowedInternalNavigation,
  validatePackagingAppUrl,
} from "../src/lib/packaging";
import { STARTER_CATEGORIES, type TransactionRecord } from "../src/lib/types";

describe("csv-parser", () => {
  it("parses localized numbers and ISO/regional dates cleanly", () => {
    expect(parseLocalizedAmount("Rp 1.250.000,00")).toBe(1250000);
    expect(parseLocalizedAmount("-$42.50")).toBe(-42.5);
    expect(parseLocalizedAmount("(125.00)")).toBe(-125);
    expect(normalizeDateString("2026-06-19")).toBe("2026-06-19");
    expect(normalizeDateString("19/06/2026")).toBe("2026-06-19");
    expect(normalizeDateString("not-a-date")).toBeNull();
  });

  it("auto-maps unambiguous statements and skips malformed lines without placeholders", () => {
    const csv = [
      "Date,Description,Debit,Credit,Category,Account",
      "2026-06-01,Kopi Kenangan,35000,,Dining,Main Checking",
      "2026-06-02,Monthly Salary,,15000000,Income,Main Checking",
      "2026-06-03,Unknown Store,50000,,NonExistentCat,Main Checking",
      "bad-date,Broken Row,10000,,,",
    ].join("\n");

    const inspection = inspectCsvText(csv);
    expect(inspection.needsManualMapping).toBe(false);

    const parsed = parseCsvWithMapping({
      csvText: csv,
      mapping: inspection.mapping,
      knownCategories: STARTER_CATEGORIES,
    });

    expect(parsed.transactions).toHaveLength(3);
    expect(parsed.skippedCount).toBe(1);
    expect(parsed.transactions[0]).toMatchObject({
      merchant: "Kopi Kenangan",
      type: "expense",
      amount: 35000,
      category: "Dining",
      receipt: false,
      source: "csv",
    });
    expect(parsed.transactions[1]).toMatchObject({
      merchant: "Monthly Salary",
      type: "income",
      amount: 15000000,
      category: "Income",
    });
    expect(parsed.transactions[2].category).toBe("Needs review");
  });

  it("flags ambiguous CSV columns so the UI shows an explicit mapping step", () => {
    const ambiguousCsv = "ColA,ColB,ColC\n2026-06-01,Coffee,25000";
    const inspection = inspectCsvText(ambiguousCsv);
    expect(inspection.needsManualMapping).toBe(true);
    expect(inspection.ambiguousReasons.length).toBeGreaterThan(0);
  });
});

describe("format & period math", () => {
  it("handles zero income savings rate without division errors and formats IDR & USD", () => {
    const tx: TransactionRecord[] = [
      {
        id: "1",
        date: "2026-06-10",
        merchant: "Lunch",
        category: "Dining",
        amount: 50000,
        type: "expense",
        account: "Cash",
        tags: [],
        receipt: false,
        source: "manual",
        fingerprint: "f1",
        createdAt: "2026-06-10T00:00:00Z",
      },
    ];
    const metrics = computePeriodMetrics(tx, "this-month", "Asia/Jakarta", "2026-06-19");
    expect(metrics.income).toBe(0);
    expect(metrics.spending).toBe(50000);
    expect(metrics.savingsRate).toBe(0);
    expect(metrics.hasPriorPeriodData).toBe(false);
    expect(metrics.spendingChangePct).toBeNull();

    const range = getPeriodDateRange("all-time", "Asia/Jakarta", "2026-06-19");
    expect(range.start).toBeNull();
    expect(range.end).toBeNull();

    expect(formatCurrency(0, "USD")).toBe("$0.00");
    expect(formatCurrency(150000, "IDR")).toContain("150.000");
  });

  it("groups itemized net worth entries cleanly by both managed account and category", () => {
    const breakdown = computeNetWorthBreakdown([
      {
        id: "1",
        name: "Wallet",
        type: "asset",
        category: "Cash",
        account: "Cash",
        netWorthCategory: "Cash",
        amount: 2000000,
      },
      {
        id: "2",
        name: "Main Checking",
        type: "asset",
        category: "BCA",
        account: "BCA",
        netWorthCategory: "Bank & Savings",
        amount: 6000000,
      },
      {
        id: "3",
        name: "Emergency Fund",
        type: "asset",
        category: "Mandiri",
        account: "Mandiri",
        netWorthCategory: "Bank & Savings",
        amount: 2000000,
      },
      {
        id: "4",
        name: "Card Statement",
        type: "liability",
        category: "BCA Card",
        account: "BCA Card",
        netWorthCategory: "Credit Card",
        amount: 1500000,
      },
    ]);

    expect(breakdown.assetsTotal).toBe(10000000);
    expect(breakdown.liabilitiesTotal).toBe(1500000);
    expect(breakdown.netWorth).toBe(8500000);
    expect(breakdown.assetsByAccount).toEqual([
      { category: "BCA", amount: 6000000, percentage: 60, count: 1 },
      { category: "Cash", amount: 2000000, percentage: 20, count: 1 },
      { category: "Mandiri", amount: 2000000, percentage: 20, count: 1 },
    ]);
    expect(breakdown.liabilitiesByAccount).toEqual([
      { category: "BCA Card", amount: 1500000, percentage: 100, count: 1 },
    ]);
    expect(breakdown.assetsByCategory).toEqual([
      { category: "Bank & Savings", amount: 8000000, percentage: 80, count: 2 },
      { category: "Cash", amount: 2000000, percentage: 20, count: 1 },
    ]);
    expect(breakdown.liabilitiesByCategory).toEqual([
      { category: "Credit Card", amount: 1500000, percentage: 100, count: 1 },
    ]);
  });

  it("resolves account and net worth category gracefully for legacy items", () => {
    const legacyBank = {
      id: "l1",
      name: "Daily Account",
      type: "asset" as const,
      category: "Bank Jago",
      amount: 3000000,
    };
    const legacyCash = {
      id: "l2",
      name: "Wallet",
      type: "asset" as const,
      category: "Cash",
      amount: 1000000,
    };
    const legacyInvest = {
      id: "l3",
      name: "Bibit RDPU",
      type: "asset" as const,
      category: "Bibit",
      amount: 2000000,
    };
    const legacyCard = {
      id: "l4",
      name: "Visa Card",
      type: "liability" as const,
      category: "BCA Visa",
      amount: 500000,
    };

    expect(resolveNetWorthItemAccount(legacyBank)).toBe("Bank Jago");
    expect(resolveNetWorthItemCategory(legacyBank)).toBe("Bank & Savings");
    expect(resolveNetWorthItemCategory(legacyCash)).toBe("Cash");
    expect(resolveNetWorthItemCategory(legacyInvest)).toBe("Investments");
    expect(resolveNetWorthItemAccount(legacyCard)).toBe("BCA Visa");
    expect(resolveNetWorthItemCategory(legacyCard)).toBe("Credit Card");

    const breakdown = computeNetWorthBreakdown([
      legacyBank,
      legacyCash,
      legacyInvest,
      legacyCard,
    ]);
    expect(breakdown.assetsTotal).toBe(6000000);
    expect(breakdown.liabilitiesTotal).toBe(500000);
    expect(breakdown.netWorth).toBe(5500000);
    expect(breakdown.assetsByAccount.map((s) => s.category)).toEqual([
      "Bank Jago",
      "Bibit",
      "Cash",
    ]);
    expect(breakdown.assetsByCategory.map((s) => s.category)).toEqual([
      "Bank & Savings",
      "Investments",
      "Cash",
    ]);
  });
});

describe("packaging URL security validation", () => {
  it("requires HTTPS for production builds and restricts internal navigation to app origin", () => {
    expect(() =>
      validatePackagingAppUrl("http://example.com", { allowHttpLocalhost: false })
    ).toThrow();

    const devOk = validatePackagingAppUrl("http://localhost:3000/", {
      allowHttpLocalhost: true,
    });
    expect(devOk.url).toBe("http://localhost:3000");

    const prodOk = validatePackagingAppUrl("https://my-kasvyn.vercel.app/");
    expect(prodOk.origin).toBe("https://my-kasvyn.vercel.app");

    expect(
      isAllowedInternalNavigation(
        "https://my-kasvyn.vercel.app/transactions",
        prodOk.origin
      )
    ).toBe(true);
    expect(
      isAllowedInternalNavigation(
        "https://drive.google.com/drive/folders/abc",
        prodOk.origin
      )
    ).toBe(false);
  });
});
