import {
  CURRENCY_OPTIONS,
  buildDefaultNetWorthCategoryAllocations,
  type CurrencyCode,
  type KasvynSettings,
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

export function computeIncomeByCategory(
  periodTransactions: TransactionRecord[]
): CategorySlice[] {
  const incomes = periodTransactions.filter((t) => t.type === "income");
  if (incomes.length === 0) return [];
  const totals = new Map<string, number>();
  let grandTotal = 0;

  for (const tx of incomes) {
    const cat = tx.category?.trim() || "Other Income";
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

export type WaterfallStepKind = "income" | "expense" | "total";

export interface CashFlowWaterfallStep {
  id: string;
  label: string;
  fullLabel: string;
  kind: WaterfallStepKind;
  delta: number;
  start: number;
  end: number;
  range: [number, number];
}

function truncateWaterfallLabel(text: string, maxLen = 14): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

function collapseTopSlices(
  slices: CategorySlice[],
  maxItems: number,
  otherLabel: string
): Array<{ category: string; amount: number }> {
  if (slices.length <= maxItems) {
    return slices.map((s) => ({ category: s.category, amount: s.amount }));
  }
  const head = slices
    .slice(0, maxItems - 1)
    .map((s) => ({ category: s.category, amount: s.amount }));
  const restAmount =
    Math.round(
      slices.slice(maxItems - 1).reduce((acc, s) => acc + s.amount, 0) * 100
    ) / 100;
  if (restAmount > 0) {
    head.push({ category: otherLabel, amount: restAmount });
  }
  return head;
}

/**
 * Builds waterfall bridge steps where Income steps rise upward (green) and
 * Spending steps drop downward (red), ending in a Net Cash Flow summary bar.
 */
export function computeCashFlowWaterfall(
  periodTransactions: TransactionRecord[],
  mode: "category" | "month" = "category"
): CashFlowWaterfallStep[] {
  if (periodTransactions.length === 0) return [];

  const steps: CashFlowWaterfallStep[] = [];
  let running = 0;

  if (mode === "month") {
    const monthly = computeCashFlowSeries(periodTransactions);
    if (monthly.length === 0) return [];

    for (const m of monthly) {
      const shortMonth = m.label.split(" ")[0] || m.label;
      if (m.income > 0) {
        const start = running;
        const end = Math.round((running + m.income) * 100) / 100;
        steps.push({
          id: `inc-${m.monthKey}`,
          label: `${shortMonth} +`,
          fullLabel: `${m.label} — Income`,
          kind: "income",
          delta: m.income,
          start,
          end,
          range: [Math.min(start, end), Math.max(start, end)],
        });
        running = end;
      }
      if (m.spending > 0) {
        const start = running;
        const end = Math.round((running - m.spending) * 100) / 100;
        steps.push({
          id: `exp-${m.monthKey}`,
          label: `${shortMonth} −`,
          fullLabel: `${m.label} — Spending`,
          kind: "expense",
          delta: -m.spending,
          start,
          end,
          range: [Math.min(start, end), Math.max(start, end)],
        });
        running = end;
      }
    }
  } else {
    const incomeSlices = collapseTopSlices(
      computeIncomeByCategory(periodTransactions),
      5,
      "Other income"
    );
    const spendingSlices = collapseTopSlices(
      computeSpendingByCategory(periodTransactions),
      6,
      "Other spending"
    );

    for (const slice of incomeSlices) {
      const start = running;
      const end = Math.round((running + slice.amount) * 100) / 100;
      steps.push({
        id: `inc-${slice.category}`,
        label: truncateWaterfallLabel(slice.category),
        fullLabel: `${slice.category} (Income)`,
        kind: "income",
        delta: slice.amount,
        start,
        end,
        range: [Math.min(start, end), Math.max(start, end)],
      });
      running = end;
    }

    for (const slice of spendingSlices) {
      const start = running;
      const end = Math.round((running - slice.amount) * 100) / 100;
      steps.push({
        id: `exp-${slice.category}`,
        label: truncateWaterfallLabel(slice.category),
        fullLabel: `${slice.category} (Spending)`,
        kind: "expense",
        delta: -slice.amount,
        start,
        end,
        range: [Math.min(start, end), Math.max(start, end)],
      });
      running = end;
    }
  }

  if (steps.length === 0) return [];

  const finalNet = Math.round(running * 100) / 100;
  steps.push({
    id: "net-cash-flow",
    label: "Net",
    fullLabel: "Net Cash Flow",
    kind: "total",
    delta: finalNet,
    start: 0,
    end: finalNet,
    range: [Math.min(0, finalNet), Math.max(0, finalNet)],
  });

  return steps;
}

export type CashFlowTimelineMode = "daily" | "entry";

export interface CashFlowTimelinePoint {
  id: string;
  date: string;
  label: string;
  fullDate: string;
  income: number;
  spending: number;
  dailyNet: number;
  open: number;
  high: number;
  low: number;
  close: number;
  cumulative: number;
  wickRange: [number, number];
  txCount: number;
  direction: "up" | "down" | "flat";
  entryLabel?: string;
}

function formatShortTimelineDate(isoDate: string, includeYear: boolean): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(includeYear ? { year: "2-digit" } : {}),
  }).format(dt);
}

/**
 * Builds a chronological OHLC candlestick-waterfall cash flow series ordered
 * by date. Each candle opens where the previous candle closed: net inflows rise
 * in green, net outflows drop in red, intraday swings form wicks, and `close`
 * drives the cumulative trend line overlay.
 */
export function computeCashFlowTimeline(
  periodTransactions: TransactionRecord[],
  mode: CashFlowTimelineMode = "daily"
): CashFlowTimelinePoint[] {
  if (periodTransactions.length === 0) return [];

  const sorted = [...periodTransactions].sort((a, b) =>
    a.date !== b.date
      ? a.date.localeCompare(b.date)
      : a.createdAt.localeCompare(b.createdAt)
  );

  const years = new Set(sorted.map((t) => t.date.slice(0, 4)));
  const includeYear = years.size > 1;

  const points: CashFlowTimelinePoint[] = [];
  let running = 0;

  if (mode === "entry") {
    for (const tx of sorted) {
      const open = running;
      const income = tx.type === "income" ? tx.amount : 0;
      const spending = tx.type === "expense" ? tx.amount : 0;
      const dailyNet = Math.round((income - spending) * 100) / 100;
      const close = Math.round((open + dailyNet) * 100) / 100;
      const high = Math.max(open, close);
      const low = Math.min(open, close);
      running = close;

      points.push({
        id: tx.id,
        date: tx.date,
        label: formatShortTimelineDate(tx.date, includeYear),
        fullDate: formatDisplayDate(tx.date),
        income: Math.round(income * 100) / 100,
        spending: Math.round(spending * 100) / 100,
        dailyNet,
        open,
        high,
        low,
        close,
        cumulative: close,
        wickRange: [low, high],
        txCount: 1,
        direction: dailyNet >= 0 ? "up" : "down",
        entryLabel: `${tx.merchant} (${tx.category})`,
      });
    }
    return points;
  }

  const byDate = new Map<string, TransactionRecord[]>();
  for (const tx of sorted) {
    const list = byDate.get(tx.date) ?? [];
    list.push(tx);
    byDate.set(tx.date, list);
  }

  for (const [date, dayTxs] of byDate.entries()) {
    const open = running;
    let cursor = open;
    let high = open;
    let low = open;
    let income = 0;
    let spending = 0;

    for (const tx of dayTxs) {
      if (tx.type === "income") {
        income += tx.amount;
        cursor = Math.round((cursor + tx.amount) * 100) / 100;
      } else {
        spending += tx.amount;
        cursor = Math.round((cursor - tx.amount) * 100) / 100;
      }
      if (cursor > high) high = cursor;
      if (cursor < low) low = cursor;
    }

    const close = cursor;
    const dailyNet = Math.round((income - spending) * 100) / 100;
    running = close;

    points.push({
      id: `day-${date}`,
      date,
      label: formatShortTimelineDate(date, includeYear),
      fullDate: formatDisplayDate(date),
      income: Math.round(income * 100) / 100,
      spending: Math.round(spending * 100) / 100,
      dailyNet,
      open,
      high,
      low,
      close,
      cumulative: close,
      wickRange: [low, high],
      txCount: dayTxs.length,
      direction: dailyNet > 0 ? "up" : dailyNet < 0 ? "down" : "flat",
    });
  }

  return points;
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

export interface NetWorthSyncPatch {
  netWorthItems: NetWorthItem[];
  assetsTotal: number;
  liabilitiesTotal: number;
  netWorthConfigured: boolean;
  netWorthCategoryAllocations: NetWorthCategoryAllocation[];
}

/**
 * Pure helper that applies (or reverts on delete) manual transaction deltas
 * against the user's Net Worth account balances and Net Worth category buckets.
 * Only transactions carrying explicit netWorthAllocations trigger a sync patch,
 * so historical CSV / Drive imports never unexpectedly alter current balances.
 */
export function computeNetWorthSyncAfterTransactions(params: {
  settings: Pick<
    KasvynSettings,
    | "netWorthItems"
    | "assetsTotal"
    | "liabilitiesTotal"
    | "netWorthConfigured"
    | "netWorthCategoryAllocations"
  >;
  transactions: TransactionRecord[];
  direction: "apply" | "revert";
  idGenerator?: () => string;
}): NetWorthSyncPatch | null {
  const { settings, transactions, direction } = params;
  const makeId =
    params.idGenerator ??
    (() => `nw-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const eligible = transactions.filter(
    (tx) =>
      Array.isArray(tx.netWorthAllocations) &&
      tx.netWorthAllocations.length > 0
  );
  if (eligible.length === 0) return null;

  const items: NetWorthItem[] = (settings.netWorthItems ?? []).map((item) => ({
    ...item,
  }));
  const allocations: NetWorthCategoryAllocation[] = (
    settings.netWorthCategoryAllocations?.length > 0
      ? settings.netWorthCategoryAllocations
      : buildDefaultNetWorthCategoryAllocations()
  ).map((a) => ({ ...a }));

  let lumpAssets = settings.assetsTotal;
  const lumpLiabilities = settings.liabilitiesTotal;
  let configured = settings.netWorthConfigured;
  const sign = direction === "apply" ? 1 : -1;

  for (const tx of eligible) {
    const accountName = tx.account?.trim() || "";
    const txAmount = Number(tx.amount);
    if (!Number.isFinite(txAmount) || txAmount <= 0) continue;

    // 1. Update account balance
    const accountDelta = (tx.type === "income" ? txAmount : -txAmount) * sign;

    if (accountName) {
      const assetIdx = items.findIndex(
        (it) =>
          it.type === "asset" &&
          resolveNetWorthItemAccount(it).toLowerCase() ===
            accountName.toLowerCase()
      );
      if (assetIdx >= 0) {
        items[assetIdx].amount = Math.max(
          0,
          Math.round((items[assetIdx].amount + accountDelta) * 100) / 100
        );
        configured = true;
      } else {
        const liabIdx = items.findIndex(
          (it) =>
            it.type === "liability" &&
            resolveNetWorthItemAccount(it).toLowerCase() ===
              accountName.toLowerCase()
        );
        if (liabIdx >= 0) {
          // Spending on a liability account increases debt; income/payment reduces it
          items[liabIdx].amount = Math.max(
            0,
            Math.round((items[liabIdx].amount - accountDelta) * 100) / 100
          );
          configured = true;
        } else if (accountDelta > 0) {
          // Create a new asset bucket when positive income enters a managed account
          items.push({
            id: makeId(),
            name: accountName,
            type: "asset",
            category: accountName,
            account: accountName,
            amount: Math.round(accountDelta * 100) / 100,
            note: null,
          });
          configured = true;
        } else if (items.length === 0 && configured) {
          lumpAssets = Math.max(
            0,
            Math.round((lumpAssets + accountDelta) * 100) / 100
          );
        }
      }
    }

    // 2. Update Net Worth category allocations (Needs / Wants / Savings / custom)
    for (const alloc of tx.netWorthAllocations ?? []) {
      const catName = alloc.category?.trim();
      const allocAmt = Number(alloc.amount);
      if (!catName || !Number.isFinite(allocAmt) || allocAmt <= 0) continue;

      const catDelta = (tx.type === "income" ? allocAmt : -allocAmt) * sign;
      const catIdx = allocations.findIndex(
        (a) => a.category.toLowerCase() === catName.toLowerCase()
      );
      if (catIdx >= 0) {
        allocations[catIdx].amount = Math.max(
          0,
          Math.round((allocations[catIdx].amount + catDelta) * 100) / 100
        );
      } else if (catDelta > 0) {
        allocations.push({
          id: makeId(),
          category: catName,
          amount: Math.round(catDelta * 100) / 100,
        });
      }
    }
  }

  let assetsTotal = lumpAssets;
  let liabilitiesTotal = lumpLiabilities;
  if (items.length > 0) {
    const recomputed = computeNetWorthBreakdown(items);
    assetsTotal = recomputed.assetsTotal;
    liabilitiesTotal = recomputed.liabilitiesTotal;
  }

  return {
    netWorthItems: items,
    assetsTotal,
    liabilitiesTotal,
    netWorthConfigured: configured,
    netWorthCategoryAllocations: allocations,
  };
}
