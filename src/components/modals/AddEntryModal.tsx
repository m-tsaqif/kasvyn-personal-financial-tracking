"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Paperclip,
  Plus,
  Settings,
  Tag as TagIcon,
  X,
} from "lucide-react";
import { Modal } from "./Modal";
import { useKasvyn } from "../KasvynProvider";
import { formatCurrency, getTodayInTimezone } from "@/lib/format";
import {
  MAX_FILE_BYTES,
  buildDefaultNetWorthCategoryAllocations,
  type TransactionNetWorthAllocation,
  type TransactionType,
} from "@/lib/types";

export function AddEntryModal() {
  const {
    state,
    addEntryOpen,
    setAddEntryOpen,
    createTransactions,
    uploadDocuments,
    updatePreferences,
    notify,
  } = useKasvyn();

  const [type, setType] = useState<TransactionType>("expense");
  const [amount, setAmount] = useState("");
  const [merchant, setMerchant] = useState("");
  const [date, setDate] = useState("");
  const [category, setCategory] = useState("");
  const [account, setAccount] = useState("");
  const [expenseNwCategory, setExpenseNwCategory] = useState("");
  const [incomeNwAllocations, setIncomeNwAllocations] = useState<
    Record<string, string>
  >({});
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState("");
  const [hasReceipt, setHasReceipt] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const spendingCategories = state?.settings.categories ?? [];
  const incomeCategories = state?.settings.incomeCategories ?? [];
  const accounts = state?.settings.accounts ?? [];
  const allTags = state?.tags.map((t) => t.name) ?? [];
  const timezone = state?.settings.timezone ?? "Asia/Jakarta";
  const currency = state?.settings.currency ?? "IDR";

  const netWorthCategories = useMemo(() => {
    const saved = state?.settings.netWorthCategoryAllocations;
    const list =
      saved && saved.length > 0
        ? saved
        : buildDefaultNetWorthCategoryAllocations();
    return list.map((item) => item.category);
  }, [state?.settings.netWorthCategoryAllocations]);

  const activeCategoryOptions =
    type === "income" ? incomeCategories : spendingCategories;

  const parsedAmountNum = useMemo(() => {
    const n = Number(amount);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
  }, [amount]);

  const incomeAllocationStats = useMemo(() => {
    let allocated = 0;
    for (const cat of netWorthCategories) {
      const raw = (incomeNwAllocations[cat] ?? "").trim();
      if (!raw) continue;
      const val = Number(raw);
      if (Number.isFinite(val) && val > 0) {
        allocated += val;
      }
    }
    allocated = Math.round(allocated * 100) / 100;
    const remaining = Math.round((parsedAmountNum - allocated) * 100) / 100;
    const overBy =
      parsedAmountNum > 0
        ? Math.max(0, Math.round((allocated - parsedAmountNum) * 100) / 100)
        : 0;
    return { allocated, remaining, overBy };
  }, [netWorthCategories, incomeNwAllocations, parsedAmountNum]);

  // Reset cleanly every time dialog opens (never prefill fake amount or merchant)
  useEffect(() => {
    if (!addEntryOpen) return;
    setType("expense");
    setAmount("");
    setMerchant("");
    setDate(getTodayInTimezone(timezone));
    setCategory(spendingCategories[0] ?? "Needs review");
    setAccount(accounts[0] ?? "");
    setExpenseNwCategory(netWorthCategories[0] ?? "Needs");
    const emptyAlloc: Record<string, string> = {};
    for (const cat of netWorthCategories) {
      emptyAlloc[cat] = "";
    }
    setIncomeNwAllocations(emptyAlloc);
    setSelectedTags([]);
    setNewTagInput("");
    setHasReceipt(false);
    setReceiptFile(null);
    setError(null);
    setSaving(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addEntryOpen]);

  function handleFillRemainingIncomeCategory(cat: string) {
    if (parsedAmountNum <= 0 || incomeAllocationStats.remaining <= 0.005) {
      return;
    }
    setError(null);
    setIncomeNwAllocations((prev) => {
      const cur = Number((prev[cat] ?? "").trim() || "0");
      const safeCur = Number.isFinite(cur) && cur >= 0 ? cur : 0;
      const next =
        Math.round((safeCur + incomeAllocationStats.remaining) * 100) / 100;
      return { ...prev, [cat]: String(next) };
    });
  }

  function toggleTag(tagName: string) {
    setSelectedTags((prev) =>
      prev.some((t) => t.toLowerCase() === tagName.toLowerCase())
        ? prev.filter((t) => t.toLowerCase() !== tagName.toLowerCase())
        : [...prev, tagName]
    );
  }

  async function handleAddInlineTag() {
    const cleaned = newTagInput.trim();
    if (!cleaned) return;
    if (!selectedTags.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
      setSelectedTags((prev) => [...prev, cleaned]);
    }
    setNewTagInput("");
    if (!allTags.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
      try {
        await updatePreferences({ tags: [...allTags, cleaned] });
      } catch {
        // Will also be persisted when the transaction is saved
      }
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Please enter a valid positive amount.");
      return;
    }
    if (!merchant.trim()) {
      setError("Please enter a merchant or income source.");
      return;
    }
    if (!date) {
      setError("Please choose a valid transaction date.");
      return;
    }
    if (accounts.length > 0 && !account) {
      setError("Please select an account.");
      return;
    }
    if (hasReceipt && receiptFile && receiptFile.size > MAX_FILE_BYTES) {
      setError("Receipt file exceeds the 20 MB maximum size limit.");
      return;
    }

    let netWorthAllocations: TransactionNetWorthAllocation[] = [];
    if (type === "expense") {
      if (expenseNwCategory && expenseNwCategory !== "__none__") {
        netWorthAllocations = [
          {
            category: expenseNwCategory,
            amount: Math.round(parsedAmount * 100) / 100,
          },
        ];
      }
    } else {
      let totalAlloc = 0;
      for (const cat of netWorthCategories) {
        const raw = (incomeNwAllocations[cat] ?? "").trim();
        if (!raw) continue;
        const val = Number(raw);
        if (!Number.isFinite(val) || val < 0) {
          setError(
            `Enter a valid non-negative Net Worth allocation for "${cat}".`
          );
          return;
        }
        if (val > 0) {
          const rounded = Math.round(val * 100) / 100;
          totalAlloc += rounded;
          netWorthAllocations.push({ category: cat, amount: rounded });
        }
      }
      totalAlloc = Math.round(totalAlloc * 100) / 100;
      if (totalAlloc > parsedAmount + 0.005) {
        setError(
          `Net worth category allocation (${formatCurrency(totalAlloc, currency)}) cannot exceed the income amount (${formatCurrency(parsedAmount, currency)}).`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const result = await createTransactions({
        type,
        amount: parsedAmount,
        merchant: merchant.trim(),
        date,
        category:
          category || (type === "income" ? "Other Income" : "Needs review"),
        account: account || "Imported account",
        tags: selectedTags,
        receipt: hasReceipt,
        source: "manual",
        netWorthAllocations,
      });

      if (result.duplicateCount > 0 && result.insertedCount === 0) {
        setError(
          "This entry matches an existing transaction fingerprint (same date, merchant, amount, and account) and was skipped as a duplicate."
        );
        setSaving(false);
        return;
      }

      if (hasReceipt && receiptFile) {
        await uploadDocuments([receiptFile], { autoExtract: false });
      }

      notify(
        "success",
        `Saved ${type} entry for ${merchant.trim()}${
          hasReceipt && receiptFile ? " with receipt attached" : ""
        }.`
      );
      setAddEntryOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save transaction."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={addEntryOpen}
      onClose={() => !saving && setAddEntryOpen(false)}
      title="Add entry"
      description="Record a manual expense or income transaction."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Segmented Expense / Income */}
        <div
          role="radiogroup"
          aria-label="Transaction type"
          className="grid grid-cols-2 gap-1.5 rounded-[12px] bg-[#F3F4F8] p-1"
        >
          <button
            type="button"
            role="radio"
            aria-checked={type === "expense"}
            onClick={() => {
              setType("expense");
              setCategory(spendingCategories[0] ?? "Needs review");
              setError(null);
            }}
            className={`min-h-[44px] rounded-[10px] text-sm font-semibold transition ${
              type === "expense"
                ? "bg-white text-[#C2410C] shadow-sm"
                : "text-[#4B5563] hover:text-[#111827]"
            }`}
          >
            Expense
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={type === "income"}
            onClick={() => {
              setType("income");
              setCategory(incomeCategories[0] ?? "Salary");
              setError(null);
            }}
            className={`min-h-[44px] rounded-[10px] text-sm font-semibold transition ${
              type === "income"
                ? "bg-white text-[#15803D] shadow-sm"
                : "text-[#4B5563] hover:text-[#111827]"
            }`}
          >
            Income
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="entry-amount"
              className="mb-1.5 block text-sm font-medium text-[#111827]"
            >
              Amount ({state?.settings.currency ?? "IDR"})
            </label>
            <input
              id="entry-amount"
              type="number"
              step="any"
              min="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="ledger-input"
            />
          </div>

          <div>
            <label
              htmlFor="entry-date"
              className="mb-1.5 block text-sm font-medium text-[#111827]"
            >
              Date
            </label>
            <input
              id="entry-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="ledger-input"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="entry-merchant"
            className="mb-1.5 block text-sm font-medium text-[#111827]"
          >
            {type === "income" ? "Income source" : "Merchant"}
          </label>
          <input
            id="entry-merchant"
            type="text"
            required
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
            placeholder={
              type === "income"
                ? "Enter employer, client, or source"
                : "Enter merchant or payee name"
            }
            className="ledger-input"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="entry-category"
              className="mb-1.5 block text-sm font-medium text-[#111827]"
            >
              {type === "income" ? "Income category" : "Spending category"}
            </label>
            <select
              id="entry-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="ledger-input"
            >
              {activeCategoryOptions.length === 0 ? (
                <option value={type === "income" ? "Other Income" : "Needs review"}>
                  {type === "income" ? "Other Income" : "Needs review"}
                </option>
              ) : (
                activeCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label
              htmlFor="entry-account"
              className="mb-1.5 block text-sm font-medium text-[#111827]"
            >
              Account
            </label>
            {accounts.length === 0 ? (
              <div className="space-y-1.5">
                <select
                  id="entry-account"
                  disabled
                  value=""
                  className="ledger-input"
                >
                  <option value="">No accounts configured</option>
                </select>
                <Link
                  href="/settings"
                  onClick={() => setAddEntryOpen(false)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6558D3] hover:underline"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Add an account in Settings
                </Link>
              </div>
            ) : (
              <select
                id="entry-account"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                className="ledger-input"
              >
                {accounts.map((acc) => (
                  <option key={acc} value={acc}>
                    {acc}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Net Worth Category Selector (Expense dropdown / Income split allocation) */}
        {type === "expense" ? (
          <div>
            <label
              htmlFor="entry-nw-category"
              className="mb-1.5 flex items-center justify-between gap-2 text-sm font-medium text-[#111827]"
            >
              <span>
                Category{" "}
                <span className="font-normal text-[#6B7280]">(Net worth)</span>
              </span>
              <Link
                href="/settings#net-worth-categories"
                onClick={() => setAddEntryOpen(false)}
                className="text-xs font-semibold text-[#6558D3] hover:underline"
              >
                Manage
              </Link>
            </label>
            <select
              id="entry-nw-category"
              value={expenseNwCategory}
              onChange={(e) => setExpenseNwCategory(e.target.value)}
              className="ledger-input"
            >
              {netWorthCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
              <option value="__none__">None (do not adjust Net Worth)</option>
            </select>
            <p className="mt-1 text-xs text-[#6B7280]">
              Deducts this expense from the selected account and Net Worth
              category balance.
            </p>
          </div>
        ) : (
          <div className="rounded-[12px] border border-[#E6E8F0] bg-[#FAFBFD] p-3.5">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-[#111827]">
                  Category{" "}
                  <span className="font-normal text-[#6B7280]">
                    (Net worth allocation)
                  </span>
                </p>
                <p className="text-xs text-[#6B7280]">
                  Choose how much of this income goes into each Net Worth
                  category.
                </p>
              </div>
              {parsedAmountNum > 0 && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                    incomeAllocationStats.overBy > 0.005
                      ? "bg-[#FEF2F2] text-[#DC2626]"
                      : Math.abs(incomeAllocationStats.remaining) <= 0.005 &&
                          incomeAllocationStats.allocated > 0
                        ? "bg-[#DCFCE7] text-[#15803D]"
                        : "bg-[#F0EEFC] text-[#6558D3]"
                  }`}
                >
                  {incomeAllocationStats.overBy > 0.005 ? (
                    <>
                      Over by{" "}
                      {formatCurrency(incomeAllocationStats.overBy, currency)}
                    </>
                  ) : Math.abs(incomeAllocationStats.remaining) <= 0.005 &&
                    incomeAllocationStats.allocated > 0 ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      100% allocated
                    </>
                  ) : (
                    <>
                      Remaining:{" "}
                      {formatCurrency(
                        Math.max(0, incomeAllocationStats.remaining),
                        currency
                      )}
                    </>
                  )}
                </span>
              )}
            </div>

            <div className="space-y-2">
              {netWorthCategories.map((cat) => {
                const rawVal = incomeNwAllocations[cat] ?? "";
                const num = Number(rawVal.trim() || "0");
                const safeNum = Number.isFinite(num) && num >= 0 ? num : 0;
                const pct =
                  parsedAmountNum > 0
                    ? Math.round((safeNum / parsedAmountNum) * 1000) / 10
                    : 0;
                return (
                  <div
                    key={cat}
                    className="flex items-center justify-between gap-2 rounded-[10px] border border-[#E6E8F0] bg-white px-3 py-2"
                  >
                    <label
                      htmlFor={`entry-income-nw-${cat}`}
                      className="flex min-w-0 items-center gap-2 text-sm font-medium text-[#111827]"
                    >
                      <span className="truncate">{cat}</span>
                      {parsedAmountNum > 0 && safeNum > 0 && (
                        <span className="shrink-0 rounded-full bg-[#F0EEFC] px-2 py-0.5 text-[11px] font-semibold text-[#6558D3] tabular-nums">
                          {pct.toFixed(0)}%
                        </span>
                      )}
                    </label>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <input
                        id={`entry-income-nw-${cat}`}
                        type="number"
                        step="any"
                        min="0"
                        value={rawVal}
                        onChange={(e) =>
                          setIncomeNwAllocations((prev) => ({
                            ...prev,
                            [cat]: e.target.value,
                          }))
                        }
                        placeholder="0"
                        className="ledger-input h-9 w-32 py-1 text-right text-sm font-semibold tabular-nums sm:w-36"
                      />
                      {parsedAmountNum > 0 &&
                        incomeAllocationStats.remaining > 0.005 && (
                          <button
                            type="button"
                            onClick={() =>
                              handleFillRemainingIncomeCategory(cat)
                            }
                            title={`Fill remaining ${formatCurrency(incomeAllocationStats.remaining, currency)} into ${cat}`}
                            className="ledger-btn-secondary min-h-[36px] shrink-0 whitespace-nowrap px-2.5 py-1 text-xs"
                          >
                            + Fill
                          </button>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tags selector + simple name-only add tag */}
        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-[#111827]">
            <TagIcon className="h-4 w-4 text-[#6558D3]" />
            Tags
          </label>
          {selectedTags.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {selectedTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#F0EEFC] px-3 py-1 text-xs font-medium text-[#6558D3] hover:bg-[#E4E0FA]"
                >
                  {tag}
                  <X className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>
          )}

          {allTags.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {allTags
                .filter(
                  (t) =>
                    !selectedTags.some(
                      (s) => s.toLowerCase() === t.toLowerCase()
                    )
                )
                .map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#E6E8F0] bg-[#F9FAFB] px-3 py-1 text-xs font-medium text-[#4B5563] hover:border-[#6558D3] hover:text-[#6558D3]"
                  >
                    <Plus className="h-3 w-3" />
                    {tag}
                  </button>
                ))}
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={newTagInput}
              onChange={(e) => setNewTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddInlineTag();
                }
              }}
              placeholder="New tag name (optional)"
              aria-label="New tag name"
              className="ledger-input"
            />
            <button
              type="button"
              onClick={handleAddInlineTag}
              className="ledger-btn-secondary shrink-0 px-3.5"
            >
              <Plus className="h-4 w-4" />
              Add tag
            </button>
          </div>
        </div>

        {/* Receipt checkbox + optional file picker */}
        <div className="rounded-[12px] border border-[#E6E8F0] bg-[#F9FAFB] p-3.5">
          <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-sm font-medium text-[#111827]">
            <input
              type="checkbox"
              checked={hasReceipt}
              onChange={(e) => {
                setHasReceipt(e.target.checked);
                if (!e.target.checked) setReceiptFile(null);
              }}
              className="h-4 w-4 rounded border-[#D1D5DB] text-[#6558D3] focus:ring-[#6558D3]"
            />
            <Paperclip className="h-4 w-4 text-[#4B5563]" />
            <span>I have a receipt to attach</span>
          </label>

          {hasReceipt && (
            <div className="mt-3">
              <input
                type="file"
                accept="image/*,.pdf,.csv,.xlsx,.xls"
                onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                className="block w-full text-sm text-[#4B5563] file:mr-3 file:min-h-[40px] file:rounded-[10px] file:border-0 file:bg-[#F0EEFC] file:px-3.5 file:py-2 file:text-sm file:font-semibold file:text-[#6558D3] hover:file:bg-[#E4E0FA]"
              />
              <p className="mt-1.5 text-xs text-[#6B7280]">
                Optional. Stored privately in your document vault (max 20 MB).
              </p>
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#991B1B]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => setAddEntryOpen(false)}
            className="ledger-btn-secondary"
          >
            Cancel
          </button>
          <button type="submit" disabled={saving} className="ledger-btn-primary">
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              "Save entry"
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
