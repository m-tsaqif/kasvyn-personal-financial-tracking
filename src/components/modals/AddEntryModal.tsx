"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Loader2,
  Paperclip,
  Plus,
  Settings,
  Tag as TagIcon,
  X,
} from "lucide-react";
import { Modal } from "./Modal";
import { useKasvyn } from "../KasvynProvider";
import { getTodayInTimezone } from "@/lib/format";
import { MAX_FILE_BYTES, type TransactionType } from "@/lib/types";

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
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState("");
  const [hasReceipt, setHasReceipt] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const categories = state?.settings.categories ?? [];
  const accounts = state?.settings.accounts ?? [];
  const allTags = state?.tags.map((t) => t.name) ?? [];
  const timezone = state?.settings.timezone ?? "Asia/Jakarta";

  // Reset cleanly every time dialog opens (never prefill fake amount or merchant)
  useEffect(() => {
    if (!addEntryOpen) return;
    setType("expense");
    setAmount("");
    setMerchant("");
    setDate(getTodayInTimezone(timezone));
    setCategory(categories[0] ?? "Needs review");
    setAccount(accounts[0] ?? "");
    setSelectedTags([]);
    setNewTagInput("");
    setHasReceipt(false);
    setReceiptFile(null);
    setError(null);
    setSaving(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addEntryOpen]);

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

    setSaving(true);
    try {
      const result = await createTransactions({
        type,
        amount: parsedAmount,
        merchant: merchant.trim(),
        date,
        category: category || "Needs review",
        account: account || "Imported account",
        tags: selectedTags,
        receipt: hasReceipt,
        source: "manual",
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
            onClick={() => setType("expense")}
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
              if (categories.includes("Income")) setCategory("Income");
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
              Category
            </label>
            <select
              id="entry-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="ledger-input"
            >
              {categories.length === 0 ? (
                <option value="Needs review">Needs review</option>
              ) : (
                categories.map((cat) => (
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
