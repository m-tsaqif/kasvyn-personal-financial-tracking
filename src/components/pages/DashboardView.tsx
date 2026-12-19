"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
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
  computeCashFlowSeries,
  computeNetWorthBreakdown,
  computePeriodMetrics,
  computeSpendingByCategory,
  filterTransactionsByPeriod,
  formatCurrency,
  formatDisplayDate,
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

export function DashboardView() {
  const { state, detected, openAddEntry, openImport } = useKasvyn();
  const [nwAccountTab, setNwAccountTab] = useState<"asset" | "liability">(
    "asset"
  );
  const [nwCategoryTab, setNwCategoryTab] = useState<"asset" | "liability">(
    "asset"
  );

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

  const cashFlowSeries = useMemo(
    () => computeCashFlowSeries(periodTransactions),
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

  const hasCategoryAssets = netWorthBreakdown.assetsByCategory.length > 0;
  const hasCategoryLiabilities =
    netWorthBreakdown.liabilitiesByCategory.length > 0;
  const effectiveCategoryTab: "asset" | "liability" =
    nwCategoryTab === "liability" && hasCategoryLiabilities
      ? "liability"
      : hasCategoryAssets
        ? "asset"
        : hasCategoryLiabilities
          ? "liability"
          : "asset";
  const activeCategorySlices =
    effectiveCategoryTab === "liability"
      ? netWorthBreakdown.liabilitiesByCategory
      : netWorthBreakdown.assetsByCategory;
  const activeCategoryColors =
    effectiveCategoryTab === "liability"
      ? LIABILITY_DONUT_COLORS
      : CATEGORY_DONUT_COLORS;

  const netWorth = settings.assetsTotal - settings.liabilitiesTotal;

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
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#FFEDD5] text-[#C2410C]">
                <TrendingDown className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 text-2xl font-bold tracking-tight text-[#111827]">
              {formatCurrency(metrics.spending, currency)}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#F0F1F6] pt-3 text-xs">
            {metrics.spendingChangePct !== null ? (
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  metrics.spendingChangePct <= 0
                    ? "text-[#15803D]"
                    : "text-[#C2410C]"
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

      {/* Charts Row */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Cash Flow Chart */}
        <div className="ledger-card p-5 xl:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#111827]">
                Cash flow
              </h2>
              <p className="text-xs text-[#6B7280]">
                Monthly income vs. expenses (up to 7 months in period)
              </p>
            </div>
            {cashFlowSeries.length > 0 && (
              <div className="flex items-center gap-4 text-xs font-medium text-[#4B5563]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#6558D3]" />
                  Income
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#EA580C]" />
                  Expenses
                </span>
              </div>
            )}
          </div>

          {cashFlowSeries.length === 0 ? (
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
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={cashFlowSeries}
                  margin={{ top: 10, right: 12, left: 4, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6558D3" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#6558D3" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="spendGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#EA580C" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#EA580C" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ECEEF5" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: "#4B5563" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 12, fill: "#4B5563" }}
                    axisLine={false}
                    tickLine={false}
                    width={72}
                    tickFormatter={(v) =>
                      formatCurrency(Number(v), currency, { compact: true })
                    }
                  />
                  <Tooltip
                    formatter={(val, name) => [
                      formatCurrency(Number(val), currency),
                      name === "income" ? "Income" : "Expenses",
                    ]}
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #E6E8F0",
                      fontSize: "13px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="income"
                    stroke="#6558D3"
                    strokeWidth={2.5}
                    fill="url(#incomeGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="spending"
                    stroke="#EA580C"
                    strokeWidth={2.5}
                    fill="url(#spendGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Spending by Category Donut */}
        <div className="ledger-card p-5 xl:col-span-5">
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
                    <span className="shrink-0 text-right text-[#4B5563]">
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
                Allocation by asset &amp; liability category
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {hasCategoryAssets && hasCategoryLiabilities && (
                <div
                  role="tablist"
                  aria-label="Net worth by category view"
                  className="inline-flex rounded-[10px] bg-[#F3F4F8] p-1 text-xs font-semibold"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveCategoryTab === "asset"}
                    onClick={() => setNwCategoryTab("asset")}
                    className={`min-h-[32px] rounded-[8px] px-2.5 transition ${
                      effectiveCategoryTab === "asset"
                        ? "bg-white text-[#15803D] shadow-sm"
                        : "text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    Assets
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveCategoryTab === "liability"}
                    onClick={() => setNwCategoryTab("liability")}
                    className={`min-h-[32px] rounded-[8px] px-2.5 transition ${
                      effectiveCategoryTab === "liability"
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

          {activeCategorySlices.length === 0 ? (
            <div className="flex min-h-[220px] flex-col items-center justify-center rounded-[12px] border border-dashed border-[#D8DCE8] bg-[#F9FAFD] p-6 text-center">
              <p className="text-sm font-medium text-[#4B5563]">
                {settings.netWorthConfigured
                  ? "Net worth is stored as a single total without a category breakdown."
                  : "Categorize your assets and liabilities in Settings to see Net worth by category."}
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
                      data={activeCategorySlices}
                      dataKey="amount"
                      nameKey="category"
                      innerRadius={56}
                      outerRadius={84}
                      paddingAngle={2}
                    >
                      {activeCategorySlices.map((slice, idx) => (
                        <Cell
                          key={slice.category}
                          fill={
                            activeCategoryColors[
                              idx % activeCategoryColors.length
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
                aria-label="Net worth category breakdown"
                className="space-y-2.5 text-xs"
              >
                {activeCategorySlices.map((slice, idx) => (
                  <li
                    key={slice.category}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor:
                            activeCategoryColors[
                              idx % activeCategoryColors.length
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
