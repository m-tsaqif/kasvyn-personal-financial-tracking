"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  CreditCard,
  Edit2,
  EyeOff,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { useKasvyn } from "../KasvynProvider";
import { Modal } from "../modals/Modal";
import { toMonthlyEquivalent } from "@/lib/recurring-engine";
import {
  formatCurrency,
  formatDisplayDate,
  getTodayInTimezone,
} from "@/lib/format";
import type {
  Cadence,
  DetectedRecurringCandidate,
  SubscriptionItem,
} from "@/lib/types";

const CADENCE_LABELS: Record<Cadence, string> = {
  weekly: "Weekly",
  biweekly: "Biweekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  annual: "Annual",
};

export function SubscriptionsView() {
  const { state, detected, updatePreferences, notify } = useKasvyn();
  const settings = state!.settings;
  const currency = settings.currency;
  const timezone = settings.timezone;

  const confirmed = settings.subscriptions;
  const suggestions = detected.subscriptions;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SubscriptionItem | null>(null);
  const [serviceName, setServiceName] = useState("");
  const [category, setCategory] = useState("Subscriptions");
  const [amount, setAmount] = useState("");
  const [cadence, setCadence] = useState<Cadence>("monthly");
  const [nextRenewalDate, setNextRenewalDate] = useState("");
  const [account, setAccount] = useState("");
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totals = useMemo(() => {
    const confirmedMonthly = confirmed
      .filter((s) => s.active)
      .reduce((sum, s) => sum + toMonthlyEquivalent(s.amount, s.cadence), 0);
    const suggestedMonthly = suggestions.reduce(
      (sum, s) => sum + s.monthlyEquivalent,
      0
    );
    const monthly = confirmedMonthly + suggestedMonthly;
    return { monthly, annual: monthly * 12 };
  }, [confirmed, suggestions]);

  const nextRenewal = useMemo(() => {
    const activeItems = confirmed
      .filter((s) => s.active)
      .map((s) => ({
        name: s.serviceName,
        date: s.nextRenewalDate,
        amount: s.amount,
      }));
    const suggestedItems = suggestions.map((s) => ({
      name: `${s.merchantDisplay} (detected)`,
      date: s.nextExpectedDate,
      amount: s.averageAmount,
    }));
    const merged = [...activeItems, ...suggestedItems].sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    return merged[0] ?? null;
  }, [confirmed, suggestions]);

  function openNewModal() {
    setEditing(null);
    setServiceName("");
    setCategory(
      settings.categories.includes("Subscriptions")
        ? "Subscriptions"
        : settings.categories[0] ?? "Subscriptions"
    );
    setAmount("");
    setCadence("monthly");
    setNextRenewalDate(getTodayInTimezone(timezone));
    setAccount(settings.accounts[0] ?? "");
    setActive(true);
    setError(null);
    setModalOpen(true);
  }

  function openEditModal(item: SubscriptionItem) {
    setEditing(item);
    setServiceName(item.serviceName);
    setCategory(item.category);
    setAmount(String(item.amount));
    setCadence(item.cadence);
    setNextRenewalDate(item.nextRenewalDate);
    setAccount(item.account ?? "");
    setActive(item.active);
    setError(null);
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const num = Number(amount);
    if (!serviceName.trim() || !Number.isFinite(num) || num <= 0 || !nextRenewalDate) {
      setError("Please enter service name, positive amount, and renewal date.");
      return;
    }
    setSaving(true);
    try {
      const nextItem: SubscriptionItem = {
        id: editing?.id ?? crypto.randomUUID(),
        serviceName: serviceName.trim(),
        category: category || "Subscriptions",
        amount: num,
        cadence,
        nextRenewalDate,
        account: account || null,
        active,
        patternKey: editing?.patternKey ?? null,
      };
      const updated = editing
        ? confirmed.map((s) => (s.id === editing.id ? nextItem : s))
        : [...confirmed, nextItem];
      await updatePreferences({ subscriptions: updated });
      notify(
        "success",
        editing
          ? `Updated subscription "${nextItem.serviceName}".`
          : `Added subscription "${nextItem.serviceName}".`
      );
      setModalOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save subscription."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item: SubscriptionItem) {
    if (!window.confirm(`Remove subscription "${item.serviceName}"?`)) return;
    try {
      await updatePreferences({
        subscriptions: confirmed.filter((s) => s.id !== item.id),
      });
      notify("success", `Removed "${item.serviceName}".`);
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to remove subscription."
      );
    }
  }

  async function handleKeepSuggestion(candidate: DetectedRecurringCandidate) {
    try {
      const newSub: SubscriptionItem = {
        id: crypto.randomUUID(),
        serviceName: candidate.merchantDisplay,
        category: candidate.category || "Subscriptions",
        amount: candidate.averageAmount,
        cadence: candidate.cadence,
        nextRenewalDate: candidate.nextExpectedDate,
        account: candidate.account || null,
        active: true,
        patternKey: candidate.patternKey,
      };
      await updatePreferences({ subscriptions: [...confirmed, newSub] });
      notify("success", `Confirmed subscription "${candidate.merchantDisplay}".`);
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to confirm subscription."
      );
    }
  }

  async function handleIgnoreSuggestion(candidate: DetectedRecurringCandidate) {
    try {
      await updatePreferences({
        dismissedPatterns: [
          ...settings.dismissedPatterns,
          candidate.patternKey,
        ],
      });
      notify(
        "info",
        `Ignored suggestion for "${candidate.merchantDisplay}". Restore anytime in Settings.`
      );
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to ignore suggestion."
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm text-[#4B5563]">
            Track streaming, cloud, membership, and software subscriptions.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="ledger-btn-primary shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add subscription
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="ledger-card p-5">
          <p className="text-sm font-medium text-[#4B5563]">
            Estimated monthly subscriptions
          </p>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums">
            {formatCurrency(totals.monthly, currency)}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Confirmed active + detected suggestions
          </p>
        </div>

        <div className="ledger-card p-5">
          <p className="text-sm font-medium text-[#4B5563]">
            Estimated annual subscriptions
          </p>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums">
            {formatCurrency(totals.annual, currency)}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Projected 12-month spend
          </p>
        </div>

        <div className="ledger-card p-5">
          <p className="text-sm font-medium text-[#4B5563]">Next renewal</p>
          {nextRenewal ? (
            <>
              <p className="mt-2 truncate text-lg font-bold text-[#111827]">
                {nextRenewal.name}
              </p>
              <p className="mt-1 text-xs text-[#4B5563]">
                {formatDisplayDate(nextRenewal.date)} ·{" "}
                <strong>{formatCurrency(nextRenewal.amount, currency)}</strong>
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-[#6B7280]">
              No renewals tracked yet.
            </p>
          )}
        </div>
      </div>

      {/* Automatic Subscription Suggestions */}
      <section className="ledger-card p-5">
        <h2 className="text-base font-semibold text-[#111827]">
          Automatic subscription suggestions ({suggestions.length})
        </h2>
        <p className="mt-0.5 text-xs text-[#6B7280]">
          Detected from repeated real transactions within ≤ 20% amount variation.
        </p>

        {suggestions.length === 0 ? (
          <div className="mt-4 rounded-[12px] border border-dashed border-[#D8DCE8] bg-[#F9FAFD] p-5 text-sm text-[#4B5563]">
            No subscription suggestions detected right now.
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {suggestions.map((cand) => (
              <div
                key={cand.patternKey}
                className="flex flex-col justify-between gap-3 rounded-[14px] border border-[#E6E8F0] bg-[#FAFBFD] p-4 sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-[#111827]">
                      {cand.merchantDisplay}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        cand.confidence === "high"
                          ? "bg-[#DCFCE7] text-[#15803D]"
                          : "bg-[#DBEAFE] text-[#1D4ED8]"
                      }`}
                    >
                      {cand.confidence === "high" ? "High confidence" : "Likely"}
                    </span>
                    <span className="rounded-full bg-[#F0EEFC] px-2.5 py-0.5 text-xs font-medium text-[#6558D3]">
                      {CADENCE_LABELS[cand.cadence]}
                    </span>
                  </div>
                  <p className="text-xs text-[#4B5563]">
                    {cand.category} · {cand.occurrenceCount} charges · Avg{" "}
                    <strong>{formatCurrency(cand.averageAmount, currency)}</strong>{" "}
                    (~{formatCurrency(cand.monthlyEquivalent, currency)}/mo) · Next{" "}
                    {formatDisplayDate(cand.nextExpectedDate)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleKeepSuggestion(cand)}
                    className="ledger-btn-primary px-3.5 text-xs"
                  >
                    <Check className="h-4 w-4" />
                    Keep
                  </button>
                  <button
                    type="button"
                    onClick={() => handleIgnoreSuggestion(cand)}
                    className="ledger-btn-secondary px-3.5 text-xs"
                  >
                    <EyeOff className="h-4 w-4" />
                    Ignore
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Confirmed Subscriptions */}
      <section className="ledger-card p-5">
        <h2 className="mb-4 text-base font-semibold text-[#111827]">
          Confirmed subscriptions ({confirmed.length})
        </h2>

        {confirmed.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-[#D8DCE8] bg-[#F9FAFD] p-6 text-center">
            <CreditCard className="mx-auto h-7 w-7 text-[#9CA3AF]" />
            <p className="mt-2 text-sm font-medium text-[#4B5563]">
              No subscriptions saved yet.
            </p>
            <button
              type="button"
              onClick={openNewModal}
              className="ledger-btn-secondary mt-3 text-xs"
            >
              <Plus className="h-4 w-4" />
              Add subscription
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#ECEEF5]">
            {confirmed.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#111827]">
                      {item.serviceName}
                    </span>
                    <span className="rounded-full bg-[#F3F4F8] px-2.5 py-0.5 text-xs font-medium text-[#4B5563]">
                      {item.category}
                    </span>
                    <span className="rounded-full bg-[#F0EEFC] px-2.5 py-0.5 text-xs font-medium text-[#6558D3]">
                      {CADENCE_LABELS[item.cadence]}
                    </span>
                    {!item.active && (
                      <span className="rounded-full bg-[#F3F4F6] px-2.5 py-0.5 text-xs font-medium text-[#6B7280]">
                        Paused
                      </span>
                    )}
                  </div>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-[#6B7280]">
                    <Calendar className="h-3.5 w-3.5" />
                    Renews {formatDisplayDate(item.nextRenewalDate)}
                    {item.account ? ` · ${item.account}` : ""}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <div className="text-right">
                    <div className="text-sm font-bold text-[#111827] tabular-nums">
                      {formatCurrency(item.amount, currency)}
                    </div>
                    <div className="text-xs text-[#6B7280]">
                      ~
                      {formatCurrency(
                        toMonthlyEquivalent(item.amount, item.cadence),
                        currency
                      )}
                      /mo
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      aria-label={`Edit ${item.serviceName}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#E6E8F0] text-[#4B5563] hover:bg-[#F6F7FB]"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      aria-label={`Delete ${item.serviceName}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#E6E8F0] text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add / Edit Subscription Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editing ? "Edit subscription" : "Add subscription"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-[#111827]">
              Service name
            </label>
            <input
              type="text"
              required
              value={serviceName}
              onChange={(e) => setServiceName(e.target.value)}
              placeholder="e.g. Spotify, iCloud+, GitHub"
              className="ledger-input"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-[#111827]">
                Amount ({currency})
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="ledger-input"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-[#111827]">
                Cadence
              </label>
              <select
                value={cadence}
                onChange={(e) => setCadence(e.target.value as Cadence)}
                className="ledger-input"
              >
                {(Object.keys(CADENCE_LABELS) as Cadence[]).map((c) => (
                  <option key={c} value={c}>
                    {CADENCE_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-[#111827]">
                Group / Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="ledger-input"
              >
                {settings.categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-[#111827]">
                Next renewal date
              </label>
              <input
                type="date"
                required
                value={nextRenewalDate}
                onChange={(e) => setNextRenewalDate(e.target.value)}
                className="ledger-input"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-[#111827]">
              Account (optional)
            </label>
            <select
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              className="ledger-input"
            >
              <option value="">None</option>
              {settings.accounts.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 text-sm font-medium text-[#111827]">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="h-4 w-4 rounded border-[#D1D5DB] text-[#6558D3]"
            />
            Active subscription
          </label>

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
                "Save"
              )}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
