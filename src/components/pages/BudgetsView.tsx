"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Loader2,
  PieChart as PieIcon,
  Plus,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useKasvyn } from "../KasvynProvider";
import { Modal } from "../modals/Modal";
import { formatCurrency, getMonthKeyForBudget } from "@/lib/format";
import type { BudgetItem } from "@/lib/types";

export function BudgetsView() {
  const { state, updatePreferences, notify } = useKasvyn();
  const settings = state!.settings;
  const currency = settings.currency;
  const timezone = settings.timezone;
  const budgets = settings.budgets;

  const defaultMonth = getMonthKeyForBudget(settings.selectedPeriod, timezone);
  const [selectedMonth, setSelectedMonth] = useState(defaultMonth);

  // Create budget modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [newLimit, setNewLimit] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Adjust budgets modal
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [draftBudgets, setDraftBudgets] = useState<BudgetItem[]>([]);

  const monthExpensesByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of state!.transactions) {
      if (tx.type !== "expense") continue;
      if (!tx.date.startsWith(selectedMonth)) continue;
      const key = tx.category.trim().toLowerCase();
      map.set(key, (map.get(key) ?? 0) + tx.amount);
    }
    return map;
  }, [state, selectedMonth]);

  const budgetRows = useMemo(() => {
    return budgets.map((b) => {
      const spent =
        monthExpensesByCategory.get(b.category.trim().toLowerCase()) ?? 0;
      const remaining = b.monthlyLimit - spent;
      const pct = b.monthlyLimit > 0 ? (spent / b.monthlyLimit) * 100 : 0;
      const over = spent > b.monthlyLimit;
      return { ...b, spent, remaining, pct, over };
    });
  }, [budgets, monthExpensesByCategory]);

  const health = useMemo(() => {
    const activeRows = budgetRows.filter((b) => b.active);
    const totalLimit = activeRows.reduce((s, b) => s + b.monthlyLimit, 0);
    const totalSpent = activeRows.reduce((s, b) => s + b.spent, 0);
    const pct = totalLimit > 0 ? (totalSpent / totalLimit) * 100 : 0;
    const overCount = activeRows.filter((b) => b.over).length;
    return {
      activeCount: activeRows.length,
      totalLimit,
      totalSpent,
      remaining: totalLimit - totalSpent,
      pct,
      overCount,
    };
  }, [budgetRows]);

  const availableCategories = useMemo(() => {
    const used = new Set(budgets.map((b) => b.category.toLowerCase()));
    return settings.categories.filter(
      (c) => c.toLowerCase() !== "income" && !used.has(c.toLowerCase())
    );
  }, [budgets, settings.categories]);

  function openCreateModal() {
    setNewCategory(availableCategories[0] ?? settings.categories[0] ?? "Groceries");
    setNewLimit("");
    setError(null);
    setCreateOpen(true);
  }

  function openAdjustModal() {
    setDraftBudgets(budgets.map((b) => ({ ...b })));
    setError(null);
    setAdjustOpen(true);
  }

  async function handleCreateBudget(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const limitNum = Number(newLimit);
    if (!newCategory.trim() || !Number.isFinite(limitNum) || limitNum <= 0) {
      setError("Choose a category and enter a positive monthly limit.");
      return;
    }
    if (
      budgets.some(
        (b) => b.category.toLowerCase() === newCategory.trim().toLowerCase()
      )
    ) {
      setError(`A budget for "${newCategory}" already exists. Use Adjust budgets to edit it.`);
      return;
    }
    setSaving(true);
    try {
      const created: BudgetItem = {
        id: crypto.randomUUID(),
        category: newCategory.trim(),
        monthlyLimit: limitNum,
        active: true,
      };
      await updatePreferences({ budgets: [...budgets, created] });
      notify("success", `Created monthly budget for ${created.category}.`);
      setCreateOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save budget.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAdjustments(e: FormEvent) {
    e.preventDefault();
    setError(null);
    for (const b of draftBudgets) {
      if (!Number.isFinite(b.monthlyLimit) || b.monthlyLimit <= 0) {
        setError(`Budget limit for "${b.category}" must be greater than zero.`);
        return;
      }
    }
    setSaving(true);
    try {
      await updatePreferences({ budgets: draftBudgets });
      notify("success", "Updated budgets.");
      setAdjustOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to adjust budgets.");
    } finally {
      setSaving(false);
    }
  }

  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const clampedPct = Math.min(Math.max(health.pct, 0), 100);
  const ringOffset = ringCircumference - (clampedPct / 100) * ringCircumference;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <label
            htmlFor="budget-month"
            className="text-sm font-medium text-[#4B5563]"
          >
            Month:
          </label>
          <input
            id="budget-month"
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="ledger-input w-auto"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {budgets.length > 0 && (
            <button
              type="button"
              onClick={openAdjustModal}
              className="ledger-btn-secondary"
            >
              <SlidersHorizontal className="h-4 w-4" />
              Adjust budgets
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="ledger-btn-primary"
          >
            <Plus className="h-4 w-4" />
            Create budget
          </button>
        </div>
      </div>

      {budgets.length === 0 ? (
        <div className="ledger-card p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#F0EEFC] text-[#6558D3]">
            <PieIcon className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-[#111827]">
            No budgets created yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#4B5563]">
            Set monthly spending limits for your categories and track real progress directly from your saved transactions.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="ledger-btn-primary mt-5"
          >
            <Plus className="h-4 w-4" />
            Create budget
          </button>
        </div>
      ) : (
        <>
          {/* Budget Health Ring Summary */}
          <div className="ledger-card flex flex-col items-center gap-6 p-6 sm:flex-row">
            <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
              <svg className="h-32 w-32 -rotate-90" viewBox="0 0 112 112">
                <circle
                  cx="56"
                  cy="56"
                  r={ringRadius}
                  fill="none"
                  stroke="#ECEEF5"
                  strokeWidth="10"
                />
                <circle
                  cx="56"
                  cy="56"
                  r={ringRadius}
                  fill="none"
                  stroke={health.pct > 100 ? "#DC2626" : health.pct > 85 ? "#EA580C" : "#6558D3"}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className="absolute text-center">
                <div className="text-lg font-bold text-[#111827]">
                  {health.pct.toFixed(0)}%
                </div>
                <div className="text-xs text-[#6B7280]">used</div>
              </div>
            </div>

            <div className="grid w-full flex-1 grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <p className="text-xs font-medium text-[#6B7280]">
                  Total budgeted ({selectedMonth})
                </p>
                <p className="mt-1 text-xl font-bold text-[#111827] tabular-nums">
                  {formatCurrency(health.totalLimit, currency)}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#6B7280]">
                  Actual spent
                </p>
                <p className="mt-1 text-xl font-bold text-[#111827] tabular-nums">
                  {formatCurrency(health.totalSpent, currency)}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#6B7280]">
                  {health.remaining >= 0 ? "Remaining" : "Over budget"}
                </p>
                <p
                  className={`mt-1 text-xl font-bold tabular-nums ${
                    health.remaining >= 0 ? "text-[#15803D]" : "text-[#DC2626]"
                  }`}
                >
                  {formatCurrency(Math.abs(health.remaining), currency)}
                </p>
              </div>
            </div>
          </div>

          {/* Budget Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {budgetRows.map((b) => (
              <div
                key={b.id}
                className={`ledger-card p-5 ${
                  b.over ? "border-[#FCA5A5] bg-[#FFFDFD]" : ""
                } ${!b.active ? "opacity-65" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold text-[#111827]">
                        {b.category}
                      </h3>
                      {!b.active && (
                        <span className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-xs text-[#6B7280]">
                          Paused
                        </span>
                      )}
                      {b.over && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-xs font-semibold text-[#DC2626]">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Over budget
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#6B7280]">
                      Spent <strong>{formatCurrency(b.spent, currency)}</strong> of{" "}
                      {formatCurrency(b.monthlyLimit, currency)}
                    </p>
                  </div>

                  <div className="text-right">
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        b.over ? "text-[#DC2626]" : "text-[#15803D]"
                      }`}
                    >
                      {b.over
                        ? `-${formatCurrency(Math.abs(b.remaining), currency)}`
                        : `${formatCurrency(b.remaining, currency)} left`}
                    </span>
                    <div className="text-xs text-[#6B7280]">
                      {b.pct.toFixed(0)}%
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 h-2.5 w-full overflow-hidden rounded-full bg-[#ECEEF5]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      b.over
                        ? "bg-[#DC2626]"
                        : b.pct > 85
                          ? "bg-[#EA580C]"
                          : "bg-[#6558D3]"
                    }`}
                    style={{ width: `${Math.min(b.pct, 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Create Budget Modal */}
      <Modal
        open={createOpen}
        onClose={() => !saving && setCreateOpen(false)}
        title="Create budget"
        description="Set a monthly spending limit for a category."
      >
        <form onSubmit={handleCreateBudget} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-[#111827]">
              Category
            </label>
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="ledger-input"
            >
              {(availableCategories.length > 0
                ? availableCategories
                : settings.categories
              ).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-[#111827]">
              Monthly limit ({currency})
            </label>
            <input
              type="number"
              step="any"
              min="0.01"
              required
              value={newLimit}
              onChange={(e) => setNewLimit(e.target.value)}
              placeholder="Enter monthly budget limit"
              className="ledger-input"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#991B1B]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setCreateOpen(false)}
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
                "Save budget"
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Adjust Budgets Modal */}
      <Modal
        open={adjustOpen}
        onClose={() => !saving && setAdjustOpen(false)}
        title="Adjust budgets"
        description="Edit monthly limits, pause, or delete existing category budgets."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveAdjustments} className="space-y-4">
          {draftBudgets.length === 0 ? (
            <p className="text-sm text-[#6B7280]">
              All budgets removed. Save changes to persist.
            </p>
          ) : (
            <div className="space-y-3">
              {draftBudgets.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[#E6E8F0] p-3"
                >
                  <div className="min-w-[130px] flex-1">
                    <div className="text-sm font-semibold text-[#111827]">
                      {item.category}
                    </div>
                    <label className="mt-1 inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#4B5563]">
                      <input
                        type="checkbox"
                        checked={item.active}
                        onChange={(e) =>
                          setDraftBudgets((prev) =>
                            prev.map((b, i) =>
                              i === idx ? { ...b, active: e.target.checked } : b
                            )
                          )
                        }
                        className="h-3.5 w-3.5 rounded text-[#6558D3]"
                      />
                      Active
                    </label>
                  </div>

                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    value={item.monthlyLimit}
                    onChange={(e) =>
                      setDraftBudgets((prev) =>
                        prev.map((b, i) =>
                          i === idx
                            ? { ...b, monthlyLimit: Number(e.target.value) }
                            : b
                        )
                      )
                    }
                    aria-label={`Monthly limit for ${item.category}`}
                    className="ledger-input w-40"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setDraftBudgets((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label={`Delete budget for ${item.category}`}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-[#E6E8F0] text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#991B1B]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setAdjustOpen(false)}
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
                "Save changes"
              )}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
