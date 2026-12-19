import {
  CURRENCY_OPTIONS,
  type CurrencyCode,
  type NetWorthCategoryAllocation,
  type NetWorthItem,
  type PeriodKey,
  type TransactionRecord,
} from "./types";

export function isValidIsoDate(value: string): boolean {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function formatCurrency(
  amount: number,
  currency: CurrencyCode = "IDR",
  options?: { signed?: "income" | "expense" | "auto"; compact?: boolean }
): string {
  const meta =
    CURRENCY_OPTIONS.find((c) => c.code === currency) ?? CURRENCY_OPTIONS[0];
  const safeVal = Number.isFinite(amount) ? amount : 0;
  const absVal = Math.abs(safeVal);

  const formatter = new Intl.NumberFormat(meta.locale, {
    style: "currency",
    currency: meta.code,
    minimumFractionDigits: options?.compact ? 0 : meta.decimals,
    maximumFractionDigits: options?.compact ? 1 : meta.decimals,
    notation: options?.compact ? "compact" : "standard",
  });

  const formattedAbs = formatter.format(absVal);

  if (options?.signed === "income") {
    return `+${formattedAbs}`;
  }
  if (options?.signed === "expense") {
    return `-${formattedAbs}`;
  }
  if (options?.signed === "auto") {
    if (safeVal > 0) return `+${formattedAbs}`;
    if (safeVal < 0) return `-${formattedAbs}`;
    return formattedAbs;
  }
  return safeVal < 0 ? `-${formattedAbs}` : formattedAbs;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getTodayInTimezone(timezone = "Asia/Jakarta"): string {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return formatter.format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function formatDisplayDate(
  isoDate: string,
  locale = "en-US"
): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(dt);
}

export function formatDateTimeInTimezone(
  isoTimestamp: string | null | undefined,
  timezone = "Asia/Jakarta"
): string {
  if (!isoTimestamp) return "Never";
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return "Never";
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatYmd(year: number, month1Based: number, day: number): string {
  return `${year}-${pad2(month1Based)}-${pad2(day)}`;
}

function shiftMonth(year: number, month1Based: number, deltaMonths: number): {
  year: number;
  month: number;
} {
  const total = year * 12 + (month1Based - 1) + deltaMonths;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

export interface PeriodRange {
  start: string | null;
  end: string | null;
  priorStart: string | null;
  priorEnd: string | null;
}

export function getPeriodDateRange(
  period: PeriodKey,
  timezone = "Asia/Jakarta",
  referenceDate?: string
): PeriodRange {
  const today = referenceDate ?? getTodayInTimezone(timezone);
  const [y, m] = today.split("-").map(Number);

  switch (period) {
    case "all-time":
      return { start: null, end: null, priorStart: null, priorEnd: null };

    case "this-month": {
      const prev = shiftMonth(y, m, -1);
      return {
        start: formatYmd(y, m, 1),
        end: formatYmd(y, m, daysInMonth(y, m)),
        priorStart: formatYmd(prev.year, prev.month, 1),
        priorEnd: formatYmd(prev.year, prev.month, daysInMonth(prev.year, prev.month)),
      };
    }

    case "last-month": {
      const cur = shiftMonth(y, m, -1);
      const prev = shiftMonth(y, m, -2);
      return {
        start: formatYmd(cur.year, cur.month, 1),
        end: formatYmd(cur.year, cur.month, daysInMonth(cur.year, cur.month)),
        priorStart: formatYmd(prev.year, prev.month, 1),
        priorEnd: formatYmd(prev.year, prev.month, daysInMonth(prev.year, prev.month)),
      };
    }

    case "last-3-months": {
      const startM = shiftMonth(y, m, -2);
      const priorStartM = shiftMonth(y, m, -5);
      const priorEndM = shiftMonth(y, m, -3);
      return {
        start: formatYmd(startM.year, startM.month, 1),
        end: formatYmd(y, m, daysInMonth(y, m)),
        priorStart: formatYmd(priorStartM.year, priorStartM.month, 1),
        priorEnd: formatYmd(
          priorEndM.year,
          priorEndM.month,
          daysInMonth(priorEndM.year, priorEndM.month)
        ),
      };
    }

    case "last-6-months": {
      const startM = shiftMonth(y, m, -5);
      const priorStartM = shiftMonth(y, m, -11);
      const priorEndM = shiftMonth(y, m, -6);
      return {
        start: formatYmd(startM.year, startM.month, 1),
        end: formatYmd(y, m, daysInMonth(y, m)),
        priorStart: formatYmd(priorStartM.year, priorStartM.month, 1),
        priorEnd: formatYmd(
          priorEndM.year,
          priorEndM.month,
          daysInMonth(priorEndM.year, priorEndM.month)
        ),
      };
    }

    case "this-year":
      return {
        start: `${y}-01-01`,
        end: `${y}-12-31`,
        priorStart: `${y - 1}-01-01`,
        priorEnd: `${y - 1}-12-31`,
      };
  }
}

export function filterTransactionsByPeriod(
  transactions: TransactionRecord[],
  period: PeriodKey,
  timezone = "Asia/Jakarta",
  referenceDate?: string
): TransactionRecord[] {
  const { start, end } = getPeriodDateRange(period, timezone, referenceDate);
  if (!start && !end) return transactions;
  return transactions.filter((tx) => {
    if (start && tx.date < start) return false;
    if (end && tx.date > end) return false;
    return true;
  });
}

export interface PeriodMetrics {
  income: number;
  spending: number;
  net: number;
  savingsRate: number;
  transactionCount: number;
  hasPriorPeriodData: boolean;
  priorIncome: number;
  priorSpending: number;
  priorSavingsRate: number;
  incomeChangePct: number | null;
  spendingChangePct: number | null;
  savingsRateDiffPts: number | null;
}

export function computePeriodMetrics(
  transactions: TransactionRecord[],
  period: PeriodKey,
  timezone = "Asia/Jakarta",
  referenceDate?: string
): PeriodMetrics {
  const range = getPeriodDateRange(period, timezone, referenceDate);
  const currentTxs = filterTransactionsByPeriod(
    transactions,
    period,
    timezone,
    referenceDate
  );

  let income = 0;
  let spending = 0;
  for (const tx of currentTxs) {
    if (tx.type === "income") income += tx.amount;
    else spending += tx.amount;
  }
  const net = income - spending;
  const savingsRate = income > 0 ? ((income - spending) / income) * 100 : 0;

  let priorIncome = 0;
  let priorSpending = 0;
  let priorCount = 0;

  if (range.priorStart && range.priorEnd) {
    for (const tx of transactions) {
      if (tx.date >= range.priorStart && tx.date <= range.priorEnd) {
        priorCount++;
        if (tx.type === "income") priorIncome += tx.amount;
        else priorSpending += tx.amount;
      }
    }
  }

  const hasPriorPeriodData = currentTxs.length > 0 && priorCount > 0;
  const priorSavingsRate =
    priorIncome > 0 ? ((priorIncome - priorSpending) / priorIncome) * 100 : 0;

  const incomeChangePct =
    hasPriorPeriodData && priorIncome > 0 && income > 0
      ? ((income - priorIncome) / priorIncome) * 100
      : null;

  const spendingChangePct =
    hasPriorPeriodData && priorSpending > 0 && spending > 0
      ? ((spending - priorSpending) / priorSpending) * 100
      : null;

  const savingsRateDiffPts =
    hasPriorPeriodData && priorIncome > 0 && income > 0
      ? savingsRate - priorSavingsRate
      : null;

  return {
    income,
    spending,
    net,
    savingsRate,
    transactionCount: currentTxs.length,
    hasPriorPeriodData,
    priorIncome,
    priorSpending,
    priorSavingsRate,
    incomeChangePct,
    spendingChangePct,
    savingsRateDiffPts,
  };
}

export interface CashFlowPoint {
  monthKey: string; // YYYY-MM
  label: string;
  income: number;
  spending: number;
}

export function computeCashFlowSeries(
  periodTransactions: TransactionRecord[]
): CashFlowPoint[] {
  if (periodTransactions.length === 0) return [];
  const buckets = new Map<string, { income: number; spending: number }>();

  for (const tx of periodTransactions) {
    const monthKey = tx.date.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(monthKey)) continue;
    const entry = buckets.get(monthKey) ?? { income: 0, spending: 0 };
    if (tx.type === "income") entry.income += tx.amount;
    else entry.spending += tx.amount;
    buckets.set(monthKey, entry);
  }

  const sortedKeys = Array.from(buckets.keys()).sort().slice(-7);
  return sortedKeys.map((monthKey) => {
    const [y, m] = monthKey.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, 1));
    const label = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      month: "short",
      year: "2-digit",
    }).format(dt);
    const entry = buckets.get(monthKey)!;
    return {
      monthKey,
      label,
      income: Math.round(entry.income * 100) / 100,
      spending: Math.round(entry.spending * 100) / 100,
    };
  });
}

export interface CategorySlice {
  category: string;
  amount: number;
  percentage: number;
}

export function computeSpendingByCategory(
  periodTransactions: TransactionRecord[]
): CategorySlice[] {
  const expenses = periodTransactions.filter((t) => t.type === "expense");
  if (expenses.length === 0) return [];
  const totals = new Map<string, number>();
  let grandTotal = 0;

  for (const tx of expenses) {
    const cat = tx.category?.trim() || "Needs review";
    totals.set(cat, (totals.get(cat) ?? 0) + tx.amount);
    grandTotal += tx.amount;
  }

  if (grandTotal <= 0) return [];

  return Array.from(totals.entries())
    .map(([category, amount]) => ({
      category,
      amount: Math.round(amount * 100) / 100,
      percentage: Math.round((amount / grandTotal) * 1000) / 10,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export function getMonthKeyForBudget(
  selectedPeriod: PeriodKey,
  timezone = "Asia/Jakarta",
  referenceDate?: string
): string {
  const today = referenceDate ?? getTodayInTimezone(timezone);
  const [y, m] = today.split("-").map(Number);
  if (selectedPeriod === "last-month") {
    const prev = shiftMonth(y, m, -1);
    return `${prev.year}-${pad2(prev.month)}`;
  }
  return `${y}-${pad2(m)}`;
}

export interface NetWorthCategorySlice {
  category: string;
  amount: number;
  percentage: number;
  count: number;
}

export interface NetWorthBreakdown {
  assetsTotal: number;
  liabilitiesTotal: number;
  netWorth: number;
  assetsByAccount: NetWorthCategorySlice[];
  liabilitiesByAccount: NetWorthCategorySlice[];
}

export interface NetWorthAllocationSlice {
  id: string;
  category: string;
  amount: number;
  percentage: number;
  isUnallocated?: boolean;
}

export interface NetWorthCategoryAllocationSummary {
  allocatedTotal: number;
  remaining: number;
  overAllocatedBy: number;
  slices: NetWorthAllocationSlice[];
}

export function resolveNetWorthItemAccount(item: NetWorthItem): string {
  const acc = item.account?.trim();
  if (acc) return acc;
  const cat = item.category?.trim();
  if (cat) return cat;
  return item.name?.trim() || "Unassigned";
}

export function computeNetWorthBreakdown(
  items: NetWorthItem[]
): NetWorthBreakdown {
  const assetAccounts = new Map<string, { amount: number; count: number }>();
  const liabilityAccounts = new Map<string, { amount: number; count: number }>();
  let assetsTotal = 0;
  let liabilitiesTotal = 0;

  const addTo = (
    map: Map<string, { amount: number; count: number }>,
    key: string,
    amt: number
  ) => {
    const cur = map.get(key) ?? { amount: 0, count: 0 };
    cur.amount += amt;
    cur.count += 1;
    map.set(key, cur);
  };

  for (const item of items) {
    const amt = Number(item.amount);
    if (!Number.isFinite(amt) || amt < 0) continue;
    const accKey = resolveNetWorthItemAccount(item);

    if (item.type === "liability") {
      liabilitiesTotal += amt;
      addTo(liabilityAccounts, accKey, amt);
    } else {
      assetsTotal += amt;
      addTo(assetAccounts, accKey, amt);
    }
  }

  const toSlices = (
    map: Map<string, { amount: number; count: number }>,
    total: number
  ): NetWorthCategorySlice[] =>
    Array.from(map.entries())
      .filter(([, val]) => val.amount > 0)
      .map(([category, val]) => ({
        category,
        amount: Math.round(val.amount * 100) / 100,
        percentage:
          total > 0 ? Math.round((val.amount / total) * 1000) / 10 : 0,
        count: val.count,
      }))
      .sort((a, b) => b.amount - a.amount);

  const roundedAssets = Math.round(assetsTotal * 100) / 100;
  const roundedLiabilities = Math.round(liabilitiesTotal * 100) / 100;

  return {
    assetsTotal: roundedAssets,
    liabilitiesTotal: roundedLiabilities,
    netWorth: Math.round((roundedAssets - roundedLiabilities) * 100) / 100,
    assetsByAccount: toSlices(assetAccounts, roundedAssets),
    liabilitiesByAccount: toSlices(liabilityAccounts, roundedLiabilities),
  };
}

export function computeNetWorthCategoryAllocationBreakdown(
  allocations: NetWorthCategoryAllocation[],
  netWorth: number
): NetWorthCategoryAllocationSummary {
  const safeNetWorth = Number.isFinite(netWorth)
    ? Math.round(netWorth * 100) / 100
    : 0;
  const clean = allocations
    .map((item) => ({
      id: item.id,
      category: item.category.trim(),
      amount:
        Number.isFinite(item.amount) && item.amount >= 0
          ? Math.round(item.amount * 100) / 100
          : 0,
    }))
    .filter((item) => item.category.length > 0);

  const allocatedTotal =
    Math.round(clean.reduce((acc, item) => acc + item.amount, 0) * 100) / 100;
  const remaining = Math.round((safeNetWorth - allocatedTotal) * 100) / 100;
  const overAllocatedBy =
    safeNetWorth > 0
      ? Math.max(0, Math.round((allocatedTotal - safeNetWorth) * 100) / 100)
      : allocatedTotal;

  if (allocatedTotal <= 0) {
    return {
      allocatedTotal: 0,
      remaining,
      overAllocatedBy: 0,
      slices: [],
    };
  }

  const denominator =
    safeNetWorth > 0 && allocatedTotal <= safeNetWorth
      ? safeNetWorth
      : allocatedTotal;

  const slices: NetWorthAllocationSlice[] = clean
    .filter((item) => item.amount > 0)
    .map((item) => ({
      id: item.id,
      category: item.category,
      amount: item.amount,
      percentage:
        denominator > 0
          ? Math.round((item.amount / denominator) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  if (safeNetWorth > 0 && remaining > 0.005) {
    slices.push({
      id: "unallocated",
      category: "Unallocated",
      amount: remaining,
      percentage: Math.round((remaining / safeNetWorth) * 1000) / 10,
      isUnallocated: true,
    });
  }

  return {
    allocatedTotal,
    remaining,
    overAllocatedBy,
    slices,
  };
}
