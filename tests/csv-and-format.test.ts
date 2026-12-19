import { describe, expect, it } from "vitest";
import {
  inspectCsvText,
  normalizeDateString,
  parseCsvWithMapping,
  parseLocalizedAmount,
} from "../src/lib/csv-parser";
import {
  computeNetWorthBreakdown,
  computeNetWorthCategoryAllocationBreakdown,
  computePeriodMetrics,
  formatCurrency,
  getPeriodDateRange,
  resolveNetWorthItemAccount,
} from "../src/lib/format";
import {
  isAllowedInternalNavigation,
  validatePackagingAppUrl,
} from "../src/lib/packaging";
import {
  STARTER_CATEGORIES,
  buildDefaultNetWorthCategoryAllocations,
  type TransactionRecord,
} from "../src/lib/types";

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

  it("groups Step 1 net worth entries cleanly by managed account", () => {
    const breakdown = computeNetWorthBreakdown([
      {
        id: "1",
        name: "Wallet",
        type: "asset",
        category: "Cash",
        account: "Cash",
        amount: 2000000,
      },
      {
        id: "2",
        name: "Main Checking",
        type: "asset",
        category: "BCA",
        account: "BCA",
        amount: 6000000,
      },
      {
        id: "3",
        name: "Emergency Bank",
        type: "asset",
        category: "BCA",
        amount: 2000000, // legacy item without explicit account field
      },
      {
        id: "4",
        name: "Card Statement",
        type: "liability",
        category: "BCA Card",
        account: "BCA Card",
        amount: 1500000,
      },
    ]);

    expect(resolveNetWorthItemAccount({
      id: "3",
      name: "Emergency Bank",
      type: "asset",
      category: "BCA",
      amount: 2000000,
    })).toBe("BCA");
    expect(breakdown.assetsTotal).toBe(10000000);
    expect(breakdown.liabilitiesTotal).toBe(1500000);
    expect(breakdown.netWorth).toBe(8500000);
    expect(breakdown.assetsByAccount).toEqual([
      { category: "BCA", amount: 8000000, percentage: 80, count: 2 },
      { category: "Cash", amount: 2000000, percentage: 20, count: 1 },
    ]);
    expect(breakdown.liabilitiesByAccount).toEqual([
      { category: "BCA Card", amount: 1500000, percentage: 100, count: 1 },
    ]);
  });

  it("allocates Step 2 total net worth across Needs, Wants, Savings and custom categories", () => {
    const defaults = buildDefaultNetWorthCategoryAllocations();
    expect(defaults.map((d) => d.category)).toEqual([
      "Needs",
      "Wants",
      "Savings",
    ]);
    expect(defaults.every((d) => d.amount === 0)).toBe(true);

    // Full 100% allocation across default + custom category
    const full = computeNetWorthCategoryAllocationBreakdown(
      [
        { id: "1", category: "Needs", amount: 5000000 },
        { id: "2", category: "Wants", amount: 2000000 },
        { id: "3", category: "Savings", amount: 2000000 },
        { id: "4", category: "Investments", amount: 1000000 },
      ],
      10000000
    );
    expect(full.allocatedTotal).toBe(10000000);
    expect(full.remaining).toBe(0);
    expect(full.overAllocatedBy).toBe(0);
    expect(full.slices).toEqual([
      { id: "1", category: "Needs", amount: 5000000, percentage: 50 },
      { id: "2", category: "Wants", amount: 2000000, percentage: 20 },
      { id: "3", category: "Savings", amount: 2000000, percentage: 20 },
      { id: "4", category: "Investments", amount: 1000000, percentage: 10 },
    ]);

    // Partial allocation appends an Unallocated slice
    const partial = computeNetWorthCategoryAllocationBreakdown(
      [
        { id: "1", category: "Needs", amount: 5000000 },
        { id: "2", category: "Wants", amount: 0 },
        { id: "3", category: "Savings", amount: 3000000 },
      ],
      10000000
    );
    expect(partial.allocatedTotal).toBe(8000000);
    expect(partial.remaining).toBe(2000000);
    expect(partial.overAllocatedBy).toBe(0);
    expect(partial.slices).toEqual([
      { id: "1", category: "Needs", amount: 5000000, percentage: 50 },
      { id: "3", category: "Savings", amount: 3000000, percentage: 30 },
      {
        id: "unallocated",
        category: "Unallocated",
        amount: 2000000,
        percentage: 20,
        isUnallocated: true,
      },
    ]);

    // Over-allocated total is flagged clearly
    const over = computeNetWorthCategoryAllocationBreakdown(
      [
        { id: "1", category: "Needs", amount: 6000000 },
        { id: "2", category: "Savings", amount: 6000000 },
      ],
      10000000
    );
    expect(over.overAllocatedBy).toBe(2000000);
    expect(over.slices.every((s) => !s.isUnallocated)).toBe(true);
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
