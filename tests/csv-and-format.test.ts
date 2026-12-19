import { describe, expect, it } from "vitest";
import {
  inspectCsvText,
  normalizeDateString,
  parseCsvWithMapping,
  parseLocalizedAmount,
} from "../src/lib/csv-parser";
import {
  computeCashFlowTimeline,
  computeCashFlowWaterfall,
  computeIncomeByCategory,
  computeNetWorthBreakdown,
  computeNetWorthCategoryAllocationBreakdown,
  computeNetWorthSyncAfterTransactions,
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

  it("groups income by category and syncs manual transaction allocations with Net Worth", () => {
    const incomeTx: TransactionRecord = {
      id: "inc-1",
      date: "2026-06-20",
      merchant: "Monthly Salary",
      category: "Salary",
      amount: 1000000,
      type: "income",
      account: "BCA",
      tags: [],
      receipt: false,
      source: "manual",
      fingerprint: "fp-inc-1",
      createdAt: "2026-06-20T00:00:00Z",
      netWorthAllocations: [
        { category: "Needs", amount: 500000 },
        { category: "Wants", amount: 300000 },
        { category: "Savings", amount: 200000 },
      ],
    };
    const bonusTx: TransactionRecord = {
      id: "inc-2",
      date: "2026-06-21",
      merchant: "Freelance Project",
      category: "Freelance",
      amount: 3000000,
      type: "income",
      account: "BCA",
      tags: [],
      receipt: false,
      source: "manual",
      fingerprint: "fp-inc-2",
      createdAt: "2026-06-21T00:00:00Z",
      netWorthAllocations: [],
    };
    const expenseTx: TransactionRecord = {
      id: "exp-1",
      date: "2026-06-22",
      merchant: "Supermarket",
      category: "Groceries",
      amount: 150000,
      type: "expense",
      account: "Cash",
      tags: [],
      receipt: false,
      source: "manual",
      fingerprint: "fp-exp-1",
      createdAt: "2026-06-22T00:00:00Z",
      netWorthAllocations: [{ category: "Needs", amount: 150000 }],
    };

    const incomeSlices = computeIncomeByCategory([incomeTx, bonusTx, expenseTx]);
    expect(incomeSlices).toEqual([
      { category: "Freelance", amount: 3000000, percentage: 75 },
      { category: "Salary", amount: 1000000, percentage: 25 },
    ]);

    // Transactions without netWorthAllocations should not touch Net Worth
    expect(
      computeNetWorthSyncAfterTransactions({
        settings: {
          netWorthItems: [],
          assetsTotal: 0,
          liabilitiesTotal: 0,
          netWorthConfigured: false,
          netWorthCategoryAllocations: buildDefaultNetWorthCategoryAllocations(),
        },
        transactions: [bonusTx],
        direction: "apply",
      })
    ).toBeNull();

    // Starting Net Worth: Cash 2M, BCA 8M = 10M (Needs 5M, Wants 3M, Savings 2M)
    const initialSettings = {
      netWorthItems: [
        { id: "a1", name: "Cash", type: "asset" as const, category: "Cash", account: "Cash", amount: 2000000 },
        { id: "a2", name: "BCA", type: "asset" as const, category: "BCA", account: "BCA", amount: 8000000 },
      ],
      assetsTotal: 10000000,
      liabilitiesTotal: 0,
      netWorthConfigured: true,
      netWorthCategoryAllocations: [
        { id: "c1", category: "Needs", amount: 5000000 },
        { id: "c2", category: "Wants", amount: 3000000 },
        { id: "c3", category: "Savings", amount: 2000000 },
      ],
    };

    // Apply Rp 1M income split into BCA (Needs +500k, Wants +300k, Savings +200k)
    const afterIncome = computeNetWorthSyncAfterTransactions({
      settings: initialSettings,
      transactions: [incomeTx],
      direction: "apply",
    })!;
    expect(afterIncome.assetsTotal).toBe(11000000);
    expect(afterIncome.netWorthItems.find((i) => i.account === "BCA")?.amount).toBe(9000000);
    expect(afterIncome.netWorthCategoryAllocations).toEqual([
      { id: "c1", category: "Needs", amount: 5500000 },
      { id: "c2", category: "Wants", amount: 3300000 },
      { id: "c3", category: "Savings", amount: 2200000 },
    ]);

    // Apply Rp 150k expense from Cash in Needs
    const afterExpense = computeNetWorthSyncAfterTransactions({
      settings: afterIncome,
      transactions: [expenseTx],
      direction: "apply",
    })!;
    expect(afterExpense.assetsTotal).toBe(10850000);
    expect(afterExpense.netWorthItems.find((i) => i.account === "Cash")?.amount).toBe(1850000);
    expect(
      afterExpense.netWorthCategoryAllocations.find((c) => c.category === "Needs")?.amount
    ).toBe(5350000);

    // Reverting expense restores Cash & Needs cleanly
    const afterRevert = computeNetWorthSyncAfterTransactions({
      settings: afterExpense,
      transactions: [expenseTx],
      direction: "revert",
    })!;
    expect(afterRevert.assetsTotal).toBe(11000000);
    expect(afterRevert.netWorthItems.find((i) => i.account === "Cash")?.amount).toBe(2000000);
    expect(
      afterRevert.netWorthCategoryAllocations.find((c) => c.category === "Needs")?.amount
    ).toBe(5500000);
  });

  it("builds Cash Flow waterfall steps rising on income and dropping on spending (including negative net)", () => {
    const txs: TransactionRecord[] = [
      {
        id: "w1",
        date: "2026-06-01",
        merchant: "Employer",
        category: "Salary",
        amount: 5000000,
        type: "income",
        account: "BCA",
        tags: [],
        receipt: false,
        source: "manual",
        fingerprint: "w1",
        createdAt: "2026-06-01T00:00:00Z",
      },
      {
        id: "w2",
        date: "2026-06-05",
        merchant: "Client",
        category: "Freelance",
        amount: 1000000,
        type: "income",
        account: "BCA",
        tags: [],
        receipt: false,
        source: "manual",
        fingerprint: "w2",
        createdAt: "2026-06-05T00:00:00Z",
      },
      {
        id: "w3",
        date: "2026-06-10",
        merchant: "Landlord",
        category: "Housing",
        amount: 2000000,
        type: "expense",
        account: "BCA",
        tags: [],
        receipt: false,
        source: "manual",
        fingerprint: "w3",
        createdAt: "2026-06-10T00:00:00Z",
      },
      {
        id: "w4",
        date: "2026-06-12",
        merchant: "Market",
        category: "Groceries",
        amount: 1500000,
        type: "expense",
        account: "Cash",
        tags: [],
        receipt: false,
        source: "manual",
        fingerprint: "w4",
        createdAt: "2026-06-12T00:00:00Z",
      },
    ];

    const byCategory = computeCashFlowWaterfall(txs, "category");
    expect(byCategory.map((s) => ({ label: s.label, kind: s.kind, range: s.range }))).toEqual([
      { label: "Salary", kind: "income", range: [0, 5000000] },
      { label: "Freelance", kind: "income", range: [5000000, 6000000] },
      { label: "Housing", kind: "expense", range: [4000000, 6000000] },
      { label: "Groceries", kind: "expense", range: [2500000, 4000000] },
      { label: "Net", kind: "total", range: [0, 2500000] },
    ]);

    // Zero-crossing negative net case
    const deficit = computeCashFlowWaterfall([
      { ...txs[1], amount: 1000000 },
      { ...txs[2], amount: 1500000 },
    ]);
    expect(deficit.map((s) => ({ kind: s.kind, range: s.range, end: s.end }))).toEqual([
      { kind: "income", range: [0, 1000000], end: 1000000 },
      { kind: "expense", range: [-500000, 1000000], end: -500000 },
      { kind: "total", range: [-500000, 0], end: -500000 },
    ]);

    // Monthly mode
    const byMonth = computeCashFlowWaterfall(txs, "month");
    expect(byMonth).toHaveLength(3); // Jun +, Jun -, Net
    expect(byMonth[0]).toMatchObject({ kind: "income", range: [0, 6000000] });
    expect(byMonth[1]).toMatchObject({ kind: "expense", range: [2500000, 6000000] });
    expect(byMonth[2]).toMatchObject({ kind: "total", range: [0, 2500000] });

    // Chronological OHLC candlestick-waterfall timeline (Daily & Per entry)
    const dailyTimeline = computeCashFlowTimeline(
      [txs[3], txs[0], txs[2], txs[1]], // deliberately unsorted input
      "daily"
    );
    expect(
      dailyTimeline.map((p) => ({
        label: p.label,
        open: p.open,
        high: p.high,
        low: p.low,
        close: p.close,
        direction: p.direction,
      }))
    ).toEqual([
      { label: "Jun 1", open: 0, high: 5000000, low: 0, close: 5000000, direction: "up" },
      { label: "Jun 5", open: 5000000, high: 6000000, low: 5000000, close: 6000000, direction: "up" },
      { label: "Jun 10", open: 6000000, high: 6000000, low: 4000000, close: 4000000, direction: "down" },
      { label: "Jun 12", open: 4000000, high: 4000000, low: 2500000, close: 2500000, direction: "down" },
    ]);

    // Intraday wick on a single date with both income and spending
    const intraday = computeCashFlowTimeline(
      [
        { ...txs[0], date: "2026-06-20", amount: 5000000, createdAt: "2026-06-20T08:00:00Z" },
        { ...txs[2], date: "2026-06-20", amount: 2000000, createdAt: "2026-06-20T09:00:00Z" },
      ],
      "daily"
    );
    expect(intraday).toHaveLength(1);
    expect(intraday[0]).toMatchObject({
      open: 0,
      high: 5000000,
      low: 0,
      close: 3000000,
      wickRange: [0, 5000000],
      direction: "up",
    });

    const entryTimeline = computeCashFlowTimeline(
      [
        { ...txs[0], date: "2026-06-20", createdAt: "2026-06-20T08:00:00Z" },
        { ...txs[2], date: "2026-06-20", createdAt: "2026-06-20T09:00:00Z" },
      ],
      "entry"
    );
    expect(
      entryTimeline.map((p) => ({
        open: p.open,
        close: p.close,
        direction: p.direction,
      }))
    ).toEqual([
      { open: 0, close: 5000000, direction: "up" },
      { open: 5000000, close: 3000000, direction: "down" },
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
