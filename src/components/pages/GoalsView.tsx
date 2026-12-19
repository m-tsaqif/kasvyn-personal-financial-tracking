"use client";

import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  Calendar,
  Edit2,
  Loader2,
  Plus,
  Target,
  Trash2,
} from "lucide-react";
import { useKasvyn } from "../KasvynProvider";
import { Modal } from "../modals/Modal";
import { formatCurrency, formatDisplayDate } from "@/lib/format";
import type { GoalItem } from "@/lib/types";

export function GoalsView() {
  const { state, updatePreferences, notify } = useKasvyn();
  const settings = state!.settings;
  const currency = settings.currency;
  const goals = settings.goals;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<GoalItem | null>(null);
  const [name, setName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [currentAmount, setCurrentAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function openNewGoal() {
    setEditing(null);
    setName("");
    setTargetAmount("");
    setCurrentAmount("0");
    setDueDate("");
    setNote("");
    setError(null);
    setModalOpen(true);
  }

  function openEditGoal(goal: GoalItem) {
    setEditing(goal);
    setName(goal.name);
    setTargetAmount(String(goal.targetAmount));
    setCurrentAmount(String(goal.currentAmount));
    setDueDate(goal.dueDate ?? "");
    setNote(goal.note ?? "");
    setError(null);
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const targetNum = Number(targetAmount);
    const currentNum = Number(currentAmount || 0);
    if (
      !name.trim() ||
      !Number.isFinite(targetNum) ||
      targetNum <= 0 ||
      !Number.isFinite(currentNum) ||
      currentNum < 0
    ) {
      setError(
        "Enter a goal name, positive target amount, and non-negative saved amount."
      );
      return;
    }

    setSaving(true);
    try {
      const nextGoal: GoalItem = {
        id: editing?.id ?? crypto.randomUUID(),
        name: name.trim(),
        targetAmount: targetNum,
        currentAmount: currentNum,
        dueDate: dueDate || null,
        note: note.trim() || null,
      };
      const updated = editing
        ? goals.map((g) => (g.id === editing.id ? nextGoal : g))
        : [...goals, nextGoal];
      await updatePreferences({ goals: updated });
      notify(
        "success",
        editing ? `Updated goal "${nextGoal.name}".` : `Created goal "${nextGoal.name}".`
      );
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save goal.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(goal: GoalItem) {
    if (!window.confirm(`Delete goal "${goal.name}"?`)) return;
    try {
      await updatePreferences({
        goals: goals.filter((g) => g.id !== goal.id),
      });
      notify("success", `Deleted goal "${goal.name}".`);
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to delete goal."
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <p className="text-sm text-[#4B5563]">
          Track personal savings milestones with real progress and target dates.
        </p>
        <button
          type="button"
          onClick={openNewGoal}
          className="ledger-btn-primary shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add goal
        </button>
      </div>

      {goals.length === 0 ? (
        <div className="ledger-card p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#DBEAFE] text-[#1D4ED8]">
            <Target className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-[#111827]">
            No goals yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#4B5563]">
            Create a savings goal for an emergency fund, travel, home down payment, or any personal target.
          </p>
          <button
            type="button"
            onClick={openNewGoal}
            className="ledger-btn-primary mt-5"
          >
            <Plus className="h-4 w-4" />
            Create goal
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {goals.map((goal) => {
            const remaining = Math.max(goal.targetAmount - goal.currentAmount, 0);
            const pct =
              goal.targetAmount > 0
                ? Math.min((goal.currentAmount / goal.targetAmount) * 100, 100)
                : 0;
            const completed = goal.currentAmount >= goal.targetAmount;

            return (
              <div key={goal.id} className="ledger-card flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-[#111827]">
                        {goal.name}
                      </h3>
                      {goal.dueDate && (
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-[#6B7280]">
                          <Calendar className="h-3.5 w-3.5" />
                          Target date: {formatDisplayDate(goal.dueDate)}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditGoal(goal)}
                        aria-label={`Edit ${goal.name}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#E6E8F0] text-[#4B5563] hover:bg-[#F6F7FB]"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(goal)}
                        aria-label={`Delete ${goal.name}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#E6E8F0] text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex items-baseline justify-between gap-2">
                    <div>
                      <span className="text-xl font-bold text-[#111827] tabular-nums">
                        {formatCurrency(goal.currentAmount, currency)}
                      </span>
                      <span className="ml-1.5 text-xs text-[#6B7280]">
                        of {formatCurrency(goal.targetAmount, currency)}
                      </span>
                    </div>
                    <span
                      className={`text-sm font-bold ${
                        completed ? "text-[#15803D]" : "text-[#6558D3]"
                      }`}
                    >
                      {pct.toFixed(0)}%
                    </span>
                  </div>

                  <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#ECEEF5]">
                    <div
                      className={`h-full rounded-full transition-all ${
                        completed ? "bg-[#15803D]" : "bg-[#6558D3]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="mt-3 flex items-center justify-between text-xs text-[#4B5563]">
                    <span>
                      {completed
                        ? "Goal reached!"
                        : `${formatCurrency(remaining, currency)} remaining`}
                    </span>
                  </div>

                  {goal.note && (
                    <p className="mt-3 rounded-[10px] bg-[#F9FAFD] p-2.5 text-xs text-[#4B5563]">
                      {goal.note}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Goal Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editing ? "Edit goal" : "Create goal"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-[#111827]">
              Goal name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Emergency Fund"
              className="ledger-input"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-[#111827]">
                Target amount ({currency})
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                className="ledger-input"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-[#111827]">
                Current saved ({currency})
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={currentAmount}
                onChange={(e) => setCurrentAmount(e.target.value)}
                className="ledger-input"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-[#111827]">
              Due date (optional)
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="ledger-input"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-[#111827]">
              Note (optional)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add an optional note"
              className="ledger-input min-h-[80px] py-2.5"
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
              onClick={() => setModalOpen(false)}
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
                "Save goal"
              )}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
