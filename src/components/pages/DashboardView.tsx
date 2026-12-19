"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  Landmark,
  PiggyBank,
  Plus,
  Repeat,
  Settings,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Upload,
} from "lucide-react";
import { useKasvyn } from "../KasvynProvider";
import { PeriodSelector } from "../PeriodSelector";
import {
  computeCashFlowTimeline,
  computeIncomeByCategory,
  computeNetWorthBreakdown,
  computeNetWorthCategoryAllocationBreakdown,
  computePeriodMetrics,
  computeSpendingByCategory,
  filterTransactionsByPeriod,
  formatCurrency,
  formatDisplayDate,
  type CashFlowTimelineMode,
  type CashFlowTimelinePoint,
} from "@/lib/format";
import { PERIOD_LABELS } from "@/lib/types";

const DONUT_COLORS = [
  "#6558D3",
  "#EA580C",
  "#2563EB",
  "#15803D",
  "#9333EA",
  "#0891B2",
  "#D97706",
  "#64748B",
];

const INCOME_DONUT_COLORS = [
  "#15803D",
  "#0891B2",
  "#6558D3",
  "#2563EB",
  "#16A34A",
  "#0D9488",
  "#7C3AED",
  "#64748B",
];

const ASSET_DONUT_COLORS = [
  "#6558D3",
  "#15803D",
  "#2563EB",
  "#0891B2",
  "#D97706",
  "#7C3AED",
];

const CATEGORY_DONUT_COLORS = [
  "#0891B2",
  "#6558D3",
  "#15803D",
  "#D97706",
  "#2563EB",
  "#9333EA",
];

const LIABILITY_DONUT_COLORS = [
  "#EA580C",
  "#DC2626",
  "#D97706",
  "#9A3412",
];

interface CandlestickBarProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: CashFlowTimelinePoint;
}

function renderCandlestickBar(props: CandlestickBarProps) {
  const { x = 0, y = 0, width = 0, height = 0, payload } = props;
  if (!payload || !Number.isFinite(x) || !Number.isFinite(y) || width <= 0) {
    return <g />;
  }

  const topPx = height >= 0 ? y : y + height;
  const totalPx = Math.abs(height);
  const centerX = x + width / 2;
  const bodyWidth = Math.max(6, Math.min(28, width * 0.62));
  const bodyX = centerX - bodyWidth / 2;

  const isUp = payload.close > payload.open;
  const isDown = payload.close < payload.open;
  const bodyColor = isUp ? "#22C55E" : isDown ? "#EF4444" : "#64748B";
  const wickColor = isUp ? "#16A34A" : isDown ? "#DC2626" : "#64748B";

  const span = payload.high - payload.low;
  const bodyTopVal = Math.max(payload.open, payload.close);
  const bodyBottomVal = Math.min(payload.open, payload.close);

  let bodyY = topPx;
  let bodyHeight = 2.5;
  if (span > 0 && totalPx > 0) {
    const topRatio = (payload.high - bodyTopVal) / span;
    const bottomRatio = (payload.high - bodyBottomVal) / span;
    bodyY = topPx + topRatio * totalPx;
    bodyHeight = Math.max(2.5, (bottomRatio - topRatio) * totalPx);
  }

  return (
    <g>
      {/* Intraday High–Low Wick */}
      {totalPx > 0 && (
        <line
          x1={centerX}
          y1={topPx}
          x2={centerX}
          y2={topPx + totalPx}
          stroke={wickColor}
          strokeWidth={1.75}
          strokeLinecap="round"
        />
      )}
      {/* Floating Candlestick / Waterfall Body (Open → Close) */}
      <rect
        x={bodyX}
        y={bodyY}
        width={bodyWidth}
        height={bodyHeight}
        rx={2.5}
        ry={2.5}
        fill={bodyColor}
      />
    </g>
  );
}

export function DashboardView() {
  const { state, detected, openAddEntry, openImport } = useKasvyn();
  const [nwAccountTab, setNwAccountTab] = useState<"asset" | "liability">(
    "asset"
  );
  const [cashFlowMode, setCashFlowMode] =
    useState<CashFlowTimelineMode>("daily");

  const settings = state!.settings;
  const transactions = state!.transactions;
  const documents = state!.documents;
  const period = settings.selectedPeriod;
  const currency = settings.currency;
  const timezone = settings.timezone;

  const periodTransactions = useMemo(
    () => filterTransactionsByPeriod(transactions, period, timezone),
    [transactions, period, timezone]
  );

  const metrics = useMemo(
    () => computePeriodMetrics(transactions, period, timezone),
    [transactions, period, timezone]
  );

  const cashFlowTimeline = useMemo(
    () => computeCashFlowTimeline(periodTransactions, cashFlowMode),
    [periodTransactions, cashFlowMode]
  );

  const latestCashFlowNet =
    cashFlowTimeline.length > 0
      ? cashFlowTimeline[cashFlowTimeline.length - 1].close
      : 0;

  const incomeCategorySlices = useMemo(
    () => computeIncomeByCategory(periodTransactions),
    [periodTransactions]
  );

  const categorySlices = useMemo(
    () => computeSpendingByCategory(periodTransactions),
    [periodTransactions]
  );

  const recentActivity = useMemo(
    () => periodTransactions.slice(0, 5),
    [periodTransactions]
  );

  const needsReviewTxCount = useMemo(
    () =>
      transactions.filter(
        (t) => t.category.trim().toLowerCase() === "needs review"
      ).length,
    [transactions]
  );

  const reviewDocsCount = useMemo(
    () => documents.filter((d) => d.status === "review").length,
    [documents]
  );

  const comingUpItems = useMemo(() => {
    const items: Array<{
      id: string;
      name: string;
      date: string;
      amount: number;
      kind: "Recurring" | "Subscription";
      href: string;
    }> = [];

    for (const r of settings.recurring) {
      if (!r.active) continue;
      items.push({
        id: `rec-${r.id}`,
        name: r.name,
        date: r.nextDate,
        amount: r.amount,
        kind: "Recurring",
        href: "/recurring",
      });
    }
    for (const s of settings.subscriptions) {
      if (!s.active) continue;
      items.push({
        id: `sub-${s.id}`,
        name: s.serviceName,
        date: s.nextRenewalDate,
        amount: s.amount,
        kind: "Subscription",
        href: "/subscriptions",
      });
    }
    return items.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  }, [settings.recurring, settings.subscriptions]);

  const netWorthBreakdown = useMemo(
    () => computeNetWorthBreakdown(settings.netWorthItems ?? []),
    [settings.netWorthItems]
  );

  const hasAccountAssets = netWorthBreakdown.assetsByAccount.length > 0;
  const hasAccountLiabilities =
    netWorthBreakdown.liabilitiesByAccount.length > 0;
  const effectiveAccountTab: "asset" | "liability" =
    nwAccountTab === "liability" && hasAccountLiabilities
      ? "liability"
      : hasAccountAssets
        ? "asset"
        : hasAccountLiabilities
          ? "liability"
          : "asset";
  const activeAccountSlices =
    effectiveAccountTab === "liability"
      ? netWorthBreakdown.liabilitiesByAccount
      : netWorthBreakdown.assetsByAccount;
  const activeAccountColors =
    effectiveAccountTab === "liability"
      ? LIABILITY_DONUT_COLORS
      : ASSET_DONUT_COLORS;

  const netWorth = settings.assetsTotal - settings.liabilitiesTotal;

  const categoryAllocationBreakdown = useMemo(
    () =>
      computeNetWorthCategoryAllocationBreakdown(
        settings.netWorthCategoryAllocations ?? [],
        netWorth
      ),
    [settings.netWorthCategoryAllocations, netWorth]
  );

  return (
    <div className="space-y-6">
      {/* Header Row with Period Selector */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-[#4B5563]">
            Overview for{" "}
            <span className="font-semibold text-[#111827]">
              {PERIOD_LABELS[period]}
            </span>
          </p>
        </div>
        <PeriodSelector id="dashboard-period" />
      </div>

      {/* 4 Summary Cards */}
      <section
        aria-label="Financial summary"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* 1. Net Worth */}
        <div className="ledger-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[#4B5563]">
                Net Worth
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#F0EEFC] text-[#6558D3]">
                <Landmark className="h-4 w-4" />
              </span>
            </div>

            {settings.netWorthConfigured ? (
              <div className="mt-3 text-2xl font-bold tracking-tight text-[#111827]">
                {formatCurrency(netWorth, currency)}
              </div>
            ) : (
              <div className="mt-3">
                <div className="text-2xl font-bold tracking-tight text-[#111827]">
                  Not set
                </div>
                <p className="mt-1 text-xs text-[#4B5563]">
                  Enter assets &amp; liabilities in Settings.
                </p>
              </div>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#F0F1F6] pt-3 text-xs">
            {settings.netWorthConfigured ? (
              <span className="text-[#4B5563]">
                Assets {formatCurrency(settings.assetsTotal, currency, { compact: true })} − Debt{" "}
                {formatCurrency(settings.liabilitiesTotal, currency, { compact: true })}
              </span>
            ) : (
              <Link
                href="/settings#net-worth"
                className="inline-flex items-center gap-1 font-semibold text-[#6558D3] hover:underline"
              >
                <Settings className="h-3.5 w-3.5" />
                Set up in Settings
              </Link>
            )}
          </div>
        </div>

        {/* 2. Income */}
        <div className="ledger-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[#4B5563]">Income</span>
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#DCFCE7] text-[#15803D]">
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 text-2xl font-bold tracking-tight text-[#15803D]">
              {formatCurrency(metrics.income, currency)}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#F0F1F6] pt-3 text-xs">
            {metrics.incomeChangePct !== null ? (
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  metrics.incomeChangePct >= 0
                    ? "text-[#15803D]"
                    : "text-[#C2410C]"
                }`}
              >
                {metrics.incomeChangePct >= 0 ? (
                  <ArrowUpRight className="h-3.5 w-3.5" />
                ) : (
                  <ArrowDownRight className="h-3.5 w-3.5" />
                )}
                {Math.abs(metrics.incomeChangePct).toFixed(1)}% vs prior period
              </span>
            ) : (
              <span className="text-[#6B7280]">No trend yet</span>
            )}
          </div>
        </div>

        {/* 3. Spending */}
        <div className="ledger-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[#4B5563]">
                Spending
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#FEE2E2] text-[#DC2626]">
                <TrendingDown className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 text-2xl font-bold tracking-tight text-[#DC2626]">
              {formatCurrency(metrics.spending, currency)}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#F0F1F6] pt-3 text-xs">
            {metrics.spendingChangePct !== null ? (
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  metrics.spendingChangePct <= 0
                    ? "text-[#15803D]"
                    : "text-[#DC2626]"
                }`}
              >
                {metrics.spendingChangePct > 0 ? (
                  <ArrowUpRight className="h-3.5 w-3.5" />
                ) : (
                  <ArrowDownRight className="h-3.5 w-3.5" />
                )}
                {Math.abs(metrics.spendingChangePct).toFixed(1)}% vs prior period
              </span>
            ) : (
              <span className="text-[#6B7280]">No trend yet</span>
            )}
          </div>
        </div>

        {/* 4. Savings rate */}
        <div className="ledger-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[#4B5563]">
                Savings rate
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#DBEAFE] text-[#1D4ED8]">
                <PiggyBank className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 text-2xl font-bold tracking-tight text-[#111827]">
              {metrics.income > 0 ? `${metrics.savingsRate.toFixed(1)}%` : "0%"}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#F0F1F6] pt-3 text-xs">
            {metrics.income > 0 ? (
              <span className="text-[#4B5563]">
                Net cash flow:{" "}
                <strong
                  className={
                    metrics.net >= 0 ? "text-[#15803D]" : "text-[#C2410C]"
                  }
                >
                  {formatCurrency(metrics.net, currency, { signed: "auto" })}
                </strong>
              </span>
            ) : (
              <span className="text-[#6B7280]">No trend yet</span>
            )}
          </div>
        </div>
      </section>

      {/* Trading Candlestick Waterfall + Trend Line Cash Flow Row */}
      <section aria-label="Cash flow">
        <div className="ledger-card p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-base font-semibold text-[#111827]">
                  Cash flow
                </h2>
                {cashFlowTimeline.length > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                      latestCashFlowNet >= 0
                        ? "bg-[#DCFCE7] text-[#15803D]"
                        : "bg-[#FEE2E2] text-[#DC2626]"
                    }`}
                  >
                    {latestCashFlowNet >= 0 ? (
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowDownRight className="h-3.5 w-3.5" />
                    )}
                    {formatCurrency(latestCashFlowNet, currency, {
                      signed: "auto",
                    })}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Candlestick waterfall + trend line by date — green candles rise
                on income, red candles drop on spending (
                {PERIOD_LABELS[period].toLowerCase()})
              </p>
            </div>

            {cashFlowTimeline.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-3.5 text-xs font-medium text-[#4B5563]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px] bg-[#22C55E]" />
                    Income (+)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px] bg-[#EF4444]" />
                    Spending (−)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-3.5 rounded-full bg-[#6558D3]" />
                    Trend line
                  </span>
                </div>

                <div
                  role="tablist"
                  aria-label="Cash flow timeline granularity"
                  className="inline-flex rounded-[10px] bg-[#F3F4F8] p-1 text-xs font-semibold"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={cashFlowMode === "daily"}
                    onClick={() => setCashFlowMode("daily")}
                    className={`min-h-[30px] rounded-[8px] px-2.5 transition ${
                      cashFlowMode === "daily"
                        ? "bg-white text-[#111827] shadow-sm"
                        : "text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    Daily
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={cashFlowMode === "entry"}
                    onClick={() => setCashFlowMode("entry")}
                    className={`min-h-[30px] rounded-[8px] px-2.5 transition ${
                      cashFlowMode === "entry"
                        ? "bg-white text-[#111827] shadow-sm"
                        : "text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    Per entry
                  </button>
                </div>
              </div>
            )}
          </div>

          {cashFlowTimeline.length === 0 ? (
            <div className="flex min-h-[250px] flex-col items-center justify-center rounded-[12px] border border-dashed border-[#D8DCE8] bg-[#F9FAFD] p-6 text-center">
              <p className="text-sm font-medium text-[#4B5563]">
                Import or add transactions to see cash flow.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={openAddEntry}
                  className="ledger-btn-primary text-xs"
                >
                  <Plus className="h-4 w-4" />
                  Add entry
                </button>
                <button
                  type="button"
                  onClick={() => openImport("csv")}
                  className="ledger-btn-secondary text-xs"
                >
                  <Upload className="h-4 w-4" />
                  Import CSV
                </button>
              </div>
            </div>
          ) : (
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={cashFlowTimeline}
                  margin={{ top: 14, right: 8, left: 8, bottom: 6 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#ECEEF5"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: "#4B5563" }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={20}
                  />
                  <YAxis
                    orientation="right"
                    domain={["auto", "auto"]}
                    padding={{ top: 14, bottom: 14 }}
                    tick={{ fontSize: 12, fill: "#4B5563" }}
                    axisLine={false}
                    tickLine={false}
                    width={78}
                    tickFormatter={(v) =>
                      formatCurrency(Number(v), currency, { compact: true })
                    }
                  />
                  <ReferenceLine
                    y={0}
                    stroke="#94A3B8"
                    strokeDasharray="4 4"
                    strokeWidth={1.25}
                  />
                  <ReferenceLine
                    y={latestCashFlowNet}
                    stroke={latestCashFlowNet >= 0 ? "#16A34A" : "#DC2626"}
                    strokeDasharray="3 3"
                    strokeOpacity={0.55}
                    strokeWidth={1}
                  />
                  <Tooltip
                    cursor={{
                      stroke: "#94A3B8",
                      strokeWidth: 1,
                      strokeDasharray: "4 4",
                    }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) {
                        return null;
                      }
                      const pt = payload[0]
                        ?.payload as CashFlowTimelinePoint | undefined;
                      if (!pt) return null;
                      const hasWick =
                        pt.high > Math.max(pt.open, pt.close) ||
                        pt.low < Math.min(pt.open, pt.close);
                      return (
                        <div className="min-w-[205px] rounded-[12px] border border-[#E6E8F0] bg-white px-3.5 py-2.5 text-xs shadow-md">
                          <div className="flex items-center justify-between gap-3">
                            <p className="font-semibold text-[#111827]">
                              {pt.fullDate}
                            </p>
                            <span className="text-[11px] text-[#6B7280]">
                              {pt.txCount}{" "}
                              {pt.txCount === 1 ? "entry" : "entries"}
                            </span>
                          </div>
                          {pt.entryLabel && (
                            <p className="mt-0.5 truncate text-[11px] text-[#4B5563]">
                              {pt.entryLabel}
                            </p>
                          )}
                          <div className="mt-2 space-y-1 border-t border-[#F0F1F6] pt-2">
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-[#6B7280]">Open</span>
                              <span className="font-medium text-[#111827] tabular-nums">
                                {formatCurrency(pt.open, currency, {
                                  signed: "auto",
                                })}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-[#6B7280]">Close</span>
                              <strong
                                className={`font-bold tabular-nums ${
                                  pt.close >= 0
                                    ? "text-[#15803D]"
                                    : "text-[#DC2626]"
                                }`}
                              >
                                {formatCurrency(pt.close, currency, {
                                  signed: "auto",
                                })}
                              </strong>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-[#6B7280]">Change</span>
                              <span
                                className={`font-semibold tabular-nums ${
                                  pt.dailyNet >= 0
                                    ? "text-[#15803D]"
                                    : "text-[#DC2626]"
                                }`}
                              >
                                {pt.dailyNet >= 0
                                  ? `+${formatCurrency(pt.dailyNet, currency)}`
                                  : `-${formatCurrency(Math.abs(pt.dailyNet), currency)}`}
                              </span>
                            </div>
                            {hasWick && (
                              <div className="flex items-center justify-between gap-3 text-[11px] text-[#6B7280]">
                                <span>High / Low</span>
                                <span className="tabular-nums">
                                  {formatCurrency(pt.high, currency, {
                                    compact: true,
                                  })}{" "}
                                  /{" "}
                                  {formatCurrency(pt.low, currency, {
                                    compact: true,
                                  })}
                                </span>
                              </div>
                            )}
                            {(pt.income > 0 || pt.spending > 0) && (
                              <div className="mt-1.5 space-y-0.5 border-t border-[#F0F1F6] pt-1.5 text-[11px]">
                                {pt.income > 0 && (
                                  <div className="flex items-center justify-between text-[#15803D]">
                                    <span>Income</span>
                                    <span className="font-semibold tabular-nums">
                                      +{formatCurrency(pt.income, currency)}
                                    </span>
                                  </div>
                                )}
                                {pt.spending > 0 && (
                                  <div className="flex items-center justify-between text-[#DC2626]">
                                    <span>Spending</span>
                                    <span className="font-semibold tabular-nums">
                                      -{formatCurrency(pt.spending, currency)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="wickRange"
                    shape={renderCandlestickBar}
                    maxBarSize={44}
                    isAnimationActive={false}
                  />
                  <Line
                    type="linear"
                    dataKey="close"
                    stroke="#6558D3"
                    strokeWidth={2}
                    dot={
                      cashFlowTimeline.length <= 28
                        ? {
                            r: 3,
                            fill: "#6558D3",
                            stroke: "#FFFFFF",
                            strokeWidth: 1.5,
                          }
                        : false
                    }
                    activeDot={{
                      r: 5.5,
                      fill: "#6558D3",
                      stroke: "#FFFFFF",
                      strokeWidth: 2,
                    }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Income by Category & Spending by Category Row */}
      <section
        aria-label="Income and spending by category"
        className="grid grid-cols-1 gap-5 xl:grid-cols-2"
      >
        {/* Income by Category Donut */}
        <div className="ledger-card p-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#111827]">
              Income by category
            </h2>
            <p className="text-xs text-[#6B7280]">
              Income distribution for {PERIOD_LABELS[period].toLowerCase()}
            </p>
          </div>

          {incomeCategorySlices.length === 0 ? (
            <div className="flex min-h-[250px] flex-col items-center justify-center rounded-[12px] border border-dashed border-[#D8DCE8] bg-[#F9FAFD] p-6 text-center">
              <p className="text-sm font-medium text-[#4B5563]">
                No income transactions in this period yet.
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                Income you add or import will be grouped automatically by
                category.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
              <div className="h-[210px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={incomeCategorySlices}
                      dataKey="amount"
                      nameKey="category"
                      innerRadius={56}
                      outerRadius={86}
                      paddingAngle={2}
                    >
                      {incomeCategorySlices.map((slice, idx) => (
                        <Cell
                          key={slice.category}
                          fill={
                            INCOME_DONUT_COLORS[
                              idx % INCOME_DONUT_COLORS.length
                            ]
                          }
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => formatCurrency(Number(val), currency)}
                      contentStyle={{
                        borderRadius: "12px",
                        border: "1px solid #E6E8F0",
                        fontSize: "13px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <ul
                aria-label="Category income breakdown"
                className="space-y-2.5 text-xs"
              >
                {incomeCategorySlices.slice(0, 6).map((slice, idx) => (
                  <li
                    key={slice.category}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor:
                            INCOME_DONUT_COLORS[
                              idx % INCOME_DONUT_COLORS.length
                            ],
                        }}
                      />
                      <span className="truncate font-medium text-[#111827]">
                        {slice.category}
                      </span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums text-[#4B5563]">
                      <strong className="text-[#111827]">
                        {formatCurrency(slice.amount, currency)}
                      </strong>{" "}
                      ({slice.percentage.toFixed(0)}%)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Spending by Category Donut */}
        <div className="ledger-card p-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#111827]">
              Spending by category
            </h2>
            <p className="text-xs text-[#6B7280]">
              Expense distribution for {PERIOD_LABELS[period].toLowerCase()}
            </p>
          </div>

          {categorySlices.length === 0 ? (
            <div className="flex min-h-[250px] flex-col items-center justify-center rounded-[12px] border border-dashed border-[#D8DCE8] bg-[#F9FAFD] p-6 text-center">
              <p className="text-sm font-medium text-[#4B5563]">
                No expense transactions in this period yet.
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                Expenses you add or import will be grouped automatically by category.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
              <div className="h-[210px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categorySlices}
                      dataKey="amount"
                      nameKey="category"
                      innerRadius={56}
                      outerRadius={86}
                      paddingAngle={2}
                    >
                      {categorySlices.map((slice, idx) => (
                        <Cell
                          key={slice.category}
                          fill={DONUT_COLORS[idx % DONUT_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => formatCurrency(Number(val), currency)}
                      contentStyle={{
                        borderRadius: "12px",
                        border: "1px solid #E6E8F0",
                        fontSize: "13px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <ul
                aria-label="Category spending breakdown"
                className="space-y-2.5 text-xs"
              >
                {categorySlices.slice(0, 6).map((slice, idx) => (
                  <li
                    key={slice.category}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor:
                            DONUT_COLORS[idx % DONUT_COLORS.length],
                        }}
                      />
                      <span className="truncate font-medium text-[#111827]">
                        {slice.category}
                      </span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums text-[#4B5563]">
                      <strong className="text-[#111827]">
                        {formatCurrency(slice.amount, currency)}
                      </strong>{" "}
                      ({slice.percentage.toFixed(0)}%)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* Net Worth Breakdown Row: By Account & By Category Donut Charts */}
      <section
        aria-label="Net worth breakdowns"
        className="grid grid-cols-1 gap-5 xl:grid-cols-2"
      >
        {/* Card 1: Net Worth by Account */}
        <div className="ledger-card flex flex-col justify-between p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#111827]">
                Net worth by account
              </h2>
              <p className="text-xs text-[#6B7280]">
                Allocation across your managed accounts
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {hasAccountAssets && hasAccountLiabilities && (
                <div
                  role="tablist"
                  aria-label="Net worth by account view"
                  className="inline-flex rounded-[10px] bg-[#F3F4F8] p-1 text-xs font-semibold"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveAccountTab === "asset"}
                    onClick={() => setNwAccountTab("asset")}
                    className={`min-h-[32px] rounded-[8px] px-2.5 transition ${
                      effectiveAccountTab === "asset"
                        ? "bg-white text-[#15803D] shadow-sm"
                        : "text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    Assets
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveAccountTab === "liability"}
                    onClick={() => setNwAccountTab("liability")}
                    className={`min-h-[32px] rounded-[8px] px-2.5 transition ${
                      effectiveAccountTab === "liability"
                        ? "bg-white text-[#C2410C] shadow-sm"
                        : "text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    Liabilities
                  </button>
                </div>
              )}

              <Link
                href="/settings#net-worth"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-[10px] border border-[#E6E8F0] bg-white px-2.5 text-xs font-semibold text-[#6558D3] transition hover:bg-[#F6F7FB]"
              >
                <Settings className="h-3.5 w-3.5" />
                Manage
              </Link>
            </div>
          </div>

          {activeAccountSlices.length === 0 ? (
            <div className="flex min-h-[220px] flex-col items-center justify-center rounded-[12px] border border-dashed border-[#D8DCE8] bg-[#F9FAFD] p-6 text-center">
              <p className="text-sm font-medium text-[#4B5563]">
                {settings.netWorthConfigured
                  ? "Net worth is stored as a single total without an account breakdown."
                  : "Assign balances to your managed accounts in Settings to see Net worth by account."}
              </p>
              <Link
                href="/settings#net-worth"
                className="ledger-btn-primary mt-4 text-xs"
              >
                <Settings className="h-4 w-4" />
                Set up in Settings
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
              <div className="h-[210px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={activeAccountSlices}
                      dataKey="amount"
                      nameKey="category"
                      innerRadius={56}
                      outerRadius={84}
                      paddingAngle={2}
                    >
                      {activeAccountSlices.map((slice, idx) => (
                        <Cell
                          key={slice.category}
                          fill={
                            activeAccountColors[idx % activeAccountColors.length]
                          }
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => formatCurrency(Number(val), currency)}
                      contentStyle={{
                        borderRadius: "12px",
                        border: "1px solid #E6E8F0",
                        fontSize: "13px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <ul
                aria-label="Net worth account breakdown"
                className="space-y-2.5 text-xs"
              >
                {activeAccountSlices.map((slice, idx) => (
                  <li
                    key={slice.category}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor:
                            activeAccountColors[
                              idx % activeAccountColors.length
                            ],
                        }}
                      />
                      <span className="truncate font-medium text-[#111827]">
                        {slice.category}
                      </span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums text-[#4B5563]">
                      <strong className="text-[#111827]">
                        {formatCurrency(slice.amount, currency)}
                      </strong>{" "}
                      ({slice.percentage.toFixed(1)}%)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Card 2: Net Worth by Category */}
        <div className="ledger-card flex flex-col justify-between p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#111827]">
                Net worth by category
              </h2>
              <p className="text-xs text-[#6B7280]">
                {settings.netWorthConfigured && netWorth > 0
                  ? `Allocation of ${formatCurrency(netWorth, currency)} total net worth`
                  : "Needs, Wants, Savings & custom categories"}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/settings#net-worth-categories"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-[10px] border border-[#E6E8F0] bg-white px-2.5 text-xs font-semibold text-[#6558D3] transition hover:bg-[#F6F7FB]"
              >
                <Settings className="h-3.5 w-3.5" />
                Manage
              </Link>
            </div>
          </div>

          {categoryAllocationBreakdown.overAllocatedBy > 0.005 && (
            <div className="mb-3 flex items-center gap-2 rounded-[10px] border border-[#FED7AA] bg-[#FFF7ED] px-3 py-2 text-xs text-[#9A3412]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                Allocated total exceeds current Net Worth by{" "}
                <strong>
                  {formatCurrency(
                    categoryAllocationBreakdown.overAllocatedBy,
                    currency
                  )}
                </strong>
                . Adjust in Settings.
              </span>
            </div>
          )}

          {categoryAllocationBreakdown.slices.length === 0 ? (
            <div className="flex min-h-[220px] flex-col items-center justify-center rounded-[12px] border border-dashed border-[#D8DCE8] bg-[#F9FAFD] p-6 text-center">
              <p className="text-sm font-medium text-[#4B5563]">
                {settings.netWorthConfigured && netWorth > 0
                  ? "Your total Net Worth is ready. Allocate it across Needs, Wants, Savings, or custom categories in Settings."
                  : "Set up your Net worth by account in Settings first, then allocate your total Net Worth across categories."}
              </p>
              <Link
                href={
                  settings.netWorthConfigured && netWorth > 0
                    ? "/settings#net-worth-categories"
                    : "/settings#net-worth"
                }
                className="ledger-btn-primary mt-4 text-xs"
              >
                <Settings className="h-4 w-4" />
                {settings.netWorthConfigured && netWorth > 0
                  ? "Allocate in Settings"
                  : "Set up in Settings"}
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
              <div className="h-[210px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryAllocationBreakdown.slices}
                      dataKey="amount"
                      nameKey="category"
                      innerRadius={56}
                      outerRadius={84}
                      paddingAngle={2}
                    >
                      {categoryAllocationBreakdown.slices.map((slice, idx) => (
                        <Cell
                          key={slice.id}
                          fill={
                            slice.isUnallocated
                              ? "#CBD5E1"
                              : CATEGORY_DONUT_COLORS[
                                  idx % CATEGORY_DONUT_COLORS.length
                                ]
                          }
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => formatCurrency(Number(val), currency)}
                      contentStyle={{
                        borderRadius: "12px",
                        border: "1px solid #E6E8F0",
                        fontSize: "13px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <ul
                aria-label="Net worth category allocation breakdown"
                className="space-y-2.5 text-xs"
              >
                {categoryAllocationBreakdown.slices.map((slice, idx) => (
                  <li
                    key={slice.id}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor: slice.isUnallocated
                            ? "#CBD5E1"
                            : CATEGORY_DONUT_COLORS[
                                idx % CATEGORY_DONUT_COLORS.length
                              ],
                        }}
                      />
                      <span
                        className={`truncate font-medium ${
                          slice.isUnallocated
                            ? "text-[#6B7280]"
                            : "text-[#111827]"
                        }`}
                      >
                        {slice.category}
                      </span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums text-[#4B5563]">
                      <strong className="text-[#111827]">
                        {formatCurrency(slice.amount, currency)}
                      </strong>{" "}
                      ({slice.percentage.toFixed(1)}%)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* Bottom Row: Recent Activity + Insight + Coming Up */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Recent Activity */}
        <div className="ledger-card p-5 xl:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#111827]">
                Recent activity
              </h2>
              <p className="text-xs text-[#6B7280]">
                Five newest transactions in {PERIOD_LABELS[period].toLowerCase()}
              </p>
            </div>
            <Link
              href="/transactions"
              className="inline-flex items-center gap-1 text-sm font-semibold text-[#6558D3] hover:underline"
            >
              View all
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {recentActivity.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-[#D8DCE8] bg-[#F9FAFD] p-6 text-center">
              <p className="text-sm font-medium text-[#4B5563]">
                No transactions recorded for this period.
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                Add an entry manually, import a CSV bank statement, or drop files in your Drive inbox.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#F0F1F6]">
              {recentActivity.map((tx) => (
                <li
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#111827]">
                      {tx.merchant}
                    </p>
                    <p className="mt-0.5 text-xs text-[#6B7280]">
                      {formatDisplayDate(tx.date)} · {tx.category} · {tx.account}
                    </p>
                  </div>
                  <div
                    className={`shrink-0 text-sm font-semibold tabular-nums ${
                      tx.type === "income" ? "text-[#15803D]" : "text-[#111827]"
                    }`}
                  >
                    {formatCurrency(tx.amount, currency, {
                      signed: tx.type,
                    })}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Right Stack: Kasvyn Insight (Dark Navy) + Coming Up */}
        <div className="space-y-5 xl:col-span-5">
          {/* Kasvyn Insight (Factual only) */}
          <div className="rounded-[16px] bg-[#131A2E] p-5 text-white shadow-card">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-white/10 text-[#C4B5FD]">
                <Sparkles className="h-4 w-4" />
              </span>
              <h2 className="text-base font-semibold">Kasvyn insight</h2>
            </div>

            <div className="mt-3.5 space-y-2.5 text-sm text-white/90">
              {needsReviewTxCount === 0 &&
              reviewDocsCount === 0 &&
              detected.all.length === 0 ? (
                <p className="text-sm text-white/80">
                  {transactions.length === 0
                    ? "Your ledger starts completely clean. Insights will appear automatically as you add or import real records."
                    : "Everything looks categorized cleanly — zero transactions currently in Needs review."}
                </p>
              ) : (
                <>
                  {needsReviewTxCount > 0 && (
                    <div className="flex items-center justify-between gap-2 rounded-[12px] bg-white/10 px-3.5 py-2.5">
                      <span className="flex items-center gap-2 text-sm">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-[#FDBA74]" />
                        <span>
                          <strong>{needsReviewTxCount}</strong> transaction
                          {needsReviewTxCount === 1 ? "" : "s"} in{" "}
                          <em>Needs review</em>
                        </span>
                      </span>
                      <Link
                        href="/transactions?category=Needs%20review"
                        className="shrink-0 text-xs font-semibold text-[#C4B5FD] hover:underline"
                      >
                        Review
                      </Link>
                    </div>
                  )}

                  {reviewDocsCount > 0 && (
                    <div className="flex items-center justify-between gap-2 rounded-[12px] bg-white/10 px-3.5 py-2.5">
                      <span className="text-sm">
                        <strong>{reviewDocsCount}</strong> document
                        {reviewDocsCount === 1 ? "" : "s"} awaiting manual review
                      </span>
                      <Link
                        href="/documents"
                        className="shrink-0 text-xs font-semibold text-[#C4B5FD] hover:underline"
                      >
                        Open vault
                      </Link>
                    </div>
                  )}

                  {detected.all.length > 0 && (
                    <div className="flex items-center justify-between gap-2 rounded-[12px] bg-white/10 px-3.5 py-2.5">
                      <span className="flex items-center gap-2 text-sm">
                        <Repeat className="h-4 w-4 shrink-0 text-[#93C5FD]" />
                        <span>
                          <strong>{detected.all.length}</strong> recurring pattern
                          {detected.all.length === 1 ? "" : "s"} detected
                        </span>
                      </span>
                      <Link
                        href="/recurring"
                        className="shrink-0 text-xs font-semibold text-[#C4B5FD] hover:underline"
                      >
                        Inspect
                      </Link>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Coming Up */}
          <div className="ledger-card p-5">
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-[#6558D3]" />
                <h2 className="text-base font-semibold text-[#111827]">
                  Coming up
                </h2>
              </div>
              <Link
                href="/recurring"
                className="text-xs font-semibold text-[#6558D3] hover:underline"
              >
                Manage
              </Link>
            </div>

            {comingUpItems.length === 0 ? (
              <div className="rounded-[12px] border border-dashed border-[#D8DCE8] bg-[#F9FAFD] p-4 text-sm text-[#4B5563]">
                No confirmed recurring payments or subscriptions due yet.{" "}
                <Link
                  href="/recurring"
                  className="font-semibold text-[#6558D3] hover:underline"
                >
                  Go to Recurring
                </Link>
                .
              </div>
            ) : (
              <ul className="divide-y divide-[#F0F1F6]">
                {comingUpItems.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <Link
                        href={item.href}
                        className="block truncate font-medium text-[#111827] hover:text-[#6558D3]"
                      >
                        {item.name}
                      </Link>
                      <p className="text-xs text-[#6B7280]">
                        {formatDisplayDate(item.date)} · {item.kind}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold text-[#111827] tabular-nums">
                      {formatCurrency(item.amount, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
