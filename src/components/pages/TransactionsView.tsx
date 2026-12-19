"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Loader2,
  Paperclip,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useKasvyn } from "../KasvynProvider";
import { PeriodSelector } from "../PeriodSelector";
import { TagPickerModal } from "../modals/TagPickerModal";
import {
  filterTransactionsByPeriod,
  formatCurrency,
  formatDisplayDate,
} from "@/lib/format";
import type { TransactionRecord } from "@/lib/types";

export function TransactionsView() {
  const searchParams = useSearchParams();
  const {
    state,
    patchTransaction,
    deleteTransaction,
    notify,
    openAddEntry,
    openImport,
  } = useKasvyn();

  const [search, setSearch] = useState("");
  const [accountFilter, setAccountFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [tagModalTx, setTagModalTx] = useState<TransactionRecord | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);

  useEffect(() => {
    const initialCat = searchParams.get("category");
    if (initialCat) {
      setCategoryFilter(initialCat);
    }
  }, [searchParams]);

  const settings = state!.settings;
  const currency = settings.currency;
  const timezone = settings.timezone;
  const period = settings.selectedPeriod;
  const spendingCategories = settings.categories;
  const incomeCategories = useMemo(
    () => settings.incomeCategories ?? [],
    [settings.incomeCategories]
  );

  const periodFiltered = useMemo(
    () => filterTransactionsByPeriod(state!.transactions, period, timezone),
    [state, period, timezone]
  );

  const accountOptions = useMemo(() => {
    const set = new Set<string>(settings.accounts);
    for (const tx of state!.transactions) {
      if (tx.account) set.add(tx.account);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [settings.accounts, state]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>([...spendingCategories, ...incomeCategories]);
    for (const tx of state!.transactions) {
      if (tx.category) set.add(tx.category);
    }
    return Array.from(set);
  }, [spendingCategories, incomeCategories, state]);

  const visibleTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodFiltered.filter((tx) => {
      if (accountFilter !== "all" && tx.account !== accountFilter) return false;
      if (categoryFilter !== "all" && tx.category !== categoryFilter) return false;
      if (q) {
        const matchesMerchant = tx.merchant.toLowerCase().includes(q);
        const matchesCategory = tx.category.toLowerCase().includes(q);
        const matchesTag = tx.tags.some((t) => t.toLowerCase().includes(q));
        if (!matchesMerchant && !matchesCategory && !matchesTag) return false;
      }
      return true;
    });
  }, [periodFiltered, accountFilter, categoryFilter, search]);

  async function handleInlineCategoryChange(
    tx: TransactionRecord,
    nextCategory: string
  ) {
    if (tx.category === nextCategory) return;
    setInlineError(null);
    setBusyRowId(tx.id);
    try {
      await patchTransaction(tx.id, { category: nextCategory });
      notify("success", `Updated category for ${tx.merchant} to ${nextCategory}.`);
    } catch (err) {
      setInlineError(
        err instanceof Error ? err.message : "Failed to save category change."
      );
    } finally {
      setBusyRowId(null);
    }
  }

  async function handleRemoveTag(tx: TransactionRecord, tagToRemove: string) {
    setInlineError(null);
    setBusyRowId(tx.id);
    const nextTags = tx.tags.filter(
      (t) => t.toLowerCase() !== tagToRemove.toLowerCase()
    );
    try {
      await patchTransaction(tx.id, { tags: nextTags });
      notify("success", `Removed tag "${tagToRemove}" from ${tx.merchant}.`);
    } catch (err) {
      setInlineError(
        err instanceof Error ? err.message : "Failed to remove tag."
      );
    } finally {
      setBusyRowId(null);
    }
  }

  async function handleDelete(tx: TransactionRecord) {
    if (!window.confirm(`Delete transaction "${tx.merchant}" on ${tx.date}?`)) {
      return;
    }
    setInlineError(null);
    setBusyRowId(tx.id);
    try {
      await deleteTransaction(tx.id);
      notify("success", `Deleted ${tx.merchant}.`);
    } catch (err) {
      setInlineError(
        err instanceof Error ? err.message : "Failed to delete transaction."
      );
    } finally {
      setBusyRowId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Filters Toolbar */}
      <div className="ledger-card p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search merchant, category, or tag"
              aria-label="Search transactions"
              className="ledger-input pl-10"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="ledger-input"
            >
              <option value="all">All categories</option>
              {categoryOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by account"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="ledger-input"
            >
              <option value="all">All accounts</option>
              {accountOptions.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center md:col-span-2 md:justify-end">
            <PeriodSelector id="transactions-period" />
          </div>
        </div>
      </div>

      {inlineError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-sm text-[#991B1B]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{inlineError}</span>
        </div>
      )}

      {/* Results List / Table */}
      {visibleTransactions.length === 0 ? (
        <div className="ledger-card p-8 text-center">
          <h2 className="text-base font-semibold text-[#111827]">
            {state!.transactions.length === 0
              ? "No transactions yet"
              : "No matching transactions"}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#4B5563]">
            {state!.transactions.length === 0
              ? "Add your first transaction manually or import a CSV bank statement to get started."
              : "Try adjusting your search query, category/account filters, or selected date period."}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={openAddEntry}
              className="ledger-btn-primary"
            >
              <Plus className="h-4 w-4" />
              Add entry
            </button>
            <button
              type="button"
              onClick={() => openImport("csv")}
              className="ledger-btn-secondary"
            >
              <Upload className="h-4 w-4" />
              Import CSV
            </button>
          </div>
        </div>
      ) : (
        <div className="ledger-card overflow-hidden">
          {/* Desktop / Tablet Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="min-w-full divide-y divide-[#E6E8F0] text-left">
              <thead className="bg-[#F9FAFD] text-xs font-semibold uppercase tracking-wide text-[#4B5563]">
                <tr>
                  <th className="px-4 py-3.5">Date &amp; Merchant</th>
                  <th className="px-4 py-3.5">Category</th>
                  <th className="px-4 py-3.5">Account</th>
                  <th className="px-4 py-3.5">Tags</th>
                  <th className="px-4 py-3.5 text-right">Amount</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEF5] text-sm">
                {visibleTransactions.map((tx) => {
                  const isBusy = busyRowId === tx.id;
                  const baseCats =
                    tx.type === "income"
                      ? incomeCategories
                      : spendingCategories;
                  const rowCatOptions = baseCats.includes(tx.category)
                    ? baseCats
                    : [tx.category, ...baseCats];
                  const nwAllocations = tx.netWorthAllocations ?? [];
                  return (
                    <tr
                      key={tx.id}
                      className="transition hover:bg-[#FAFBFD]"
                    >
                      <td className="px-4 py-3.5 align-top">
                        <div className="font-semibold text-[#111827]">
                          {tx.merchant}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#6B7280]">
                          <span>{formatDisplayDate(tx.date)}</span>
                          {nwAllocations.length > 0 && (
                            <span
                              title={nwAllocations
                                .map(
                                  (a) =>
                                    `${a.category}: ${formatCurrency(a.amount, currency)}`
                                )
                                .join(" · ")}
                              className="inline-flex items-center rounded-full bg-[#F0EEFC] px-2 py-0.5 text-[11px] font-medium text-[#6558D3]"
                            >
                              {nwAllocations.map((a) => a.category).join(" · ")}
                            </span>
                          )}
                          {tx.receipt && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 font-medium text-[#15803D]">
                              <Paperclip className="h-3 w-3" />
                              Receipt
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`Category for ${tx.merchant}`}
                            value={tx.category}
                            disabled={isBusy}
                            onChange={(e) =>
                              handleInlineCategoryChange(tx, e.target.value)
                            }
                            className={`min-h-[38px] max-w-[180px] cursor-pointer rounded-[10px] border px-2.5 py-1 text-xs font-medium focus:border-[#6558D3] focus:outline-none focus:ring-2 focus:ring-[#6558D3]/20 ${
                              tx.category === "Needs review"
                                ? "border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]"
                                : "border-[#E6E8F0] bg-white text-[#111827]"
                            }`}
                          >
                            {rowCatOptions.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                          {isBusy && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6558D3]" />
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top text-sm text-[#4B5563]">
                        {tx.account}
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {tx.tags.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRemoveTag(tx, tag)}
                              title={`Remove tag ${tag}`}
                              className="inline-flex min-h-[28px] items-center gap-1 rounded-full bg-[#F0EEFC] px-2.5 py-0.5 text-xs font-medium text-[#6558D3] transition hover:bg-[#E4E0FA]"
                            >
                              <span>{tag}</span>
                              <X className="h-3 w-3" />
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setTagModalTx(tx)}
                            aria-label={`Add tag to ${tx.merchant}`}
                            title="Add or manage tags"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-dashed border-[#B7BCD4] text-[#4B5563] transition hover:border-[#6558D3] hover:bg-[#F0EEFC] hover:text-[#6558D3]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>

                      <td
                        className={`whitespace-nowrap px-4 py-3.5 text-right align-top font-semibold tabular-nums ${
                          tx.type === "income"
                            ? "text-[#15803D]"
                            : "text-[#111827]"
                        }`}
                      >
                        {formatCurrency(tx.amount, currency, {
                          signed: tx.type,
                        })}
                      </td>

                      <td className="px-4 py-3.5 text-right align-top">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(tx)}
                          aria-label={`Delete ${tx.merchant}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-[#6B7280] transition hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="divide-y divide-[#ECEEF5] md:hidden">
            {visibleTransactions.map((tx) => {
              const isBusy = busyRowId === tx.id;
              const baseCats =
                tx.type === "income" ? incomeCategories : spendingCategories;
              const rowCatOptions = baseCats.includes(tx.category)
                ? baseCats
                : [tx.category, ...baseCats];
              const nwAllocations = tx.netWorthAllocations ?? [];

              return (
                <div key={tx.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-base font-semibold text-[#111827]">
                        {tx.merchant}
                      </p>
                      <p className="mt-0.5 text-xs text-[#6B7280]">
                        {formatDisplayDate(tx.date)} · {tx.account}
                      </p>
                      {nwAllocations.length > 0 && (
                        <p className="mt-1 text-xs font-medium text-[#6558D3]">
                          Net worth:{" "}
                          {nwAllocations
                            .map((a) =>
                              nwAllocations.length > 1
                                ? `${a.category} (${formatCurrency(a.amount, currency)})`
                                : a.category
                            )
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <p
                        className={`text-base font-bold tabular-nums ${
                          tx.type === "income"
                            ? "text-[#15803D]"
                            : "text-[#111827]"
                        }`}
                      >
                        {formatCurrency(tx.amount, currency, {
                          signed: tx.type,
                        })}
                      </p>
                      {tx.receipt && (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-xs font-medium text-[#15803D]">
                          <Paperclip className="h-3 w-3" />
                          Receipt
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <select
                      aria-label={`Category for ${tx.merchant}`}
                      value={tx.category}
                      disabled={isBusy}
                      onChange={(e) =>
                        handleInlineCategoryChange(tx, e.target.value)
                      }
                      className="ledger-input max-w-[220px] py-1.5 text-xs font-medium"
                    >
                      {rowCatOptions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(tx)}
                      aria-label={`Delete ${tx.merchant}`}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-[12px] border border-[#E6E8F0] text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {tx.tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRemoveTag(tx, tag)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#F0EEFC] px-3 py-1 text-xs font-medium text-[#6558D3]"
                      >
                        {tag}
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setTagModalTx(tx)}
                      aria-label={`Add tag to ${tx.merchant}`}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-dashed border-[#B7BCD4] px-3 text-xs font-medium text-[#4B5563] hover:border-[#6558D3] hover:text-[#6558D3]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tag
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <TagPickerModal
        transaction={tagModalTx}
        onClose={() => setTagModalTx(null)}
      />
    </div>
  );
}
