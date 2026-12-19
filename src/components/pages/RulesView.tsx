"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Edit2,
  Loader2,
  Plus,
  Sliders,
  Tag as TagIcon,
  Trash2,
} from "lucide-react";
import { useKasvyn } from "../KasvynProvider";
import { Modal } from "../modals/Modal";
import type { RuleRecord } from "@/lib/types";

export function RulesView() {
  const { state, updatePreferences, notify } = useKasvyn();
  const rules = state!.rules;
  const tags = state!.tags;
  const transactions = state!.transactions;

  // Rule modal
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<RuleRecord | null>(null);
  const [whenText, setWhenText] = useState("");
  const [thenText, setThenText] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [savingRule, setSavingRule] = useState(false);
  const [ruleError, setRuleError] = useState<string | null>(null);

  // Tag modal (name-only!)
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [savingTag, setSavingTag] = useState(false);
  const [tagError, setTagError] = useState<string | null>(null);

  // Delete tag confirmation modal (asks before stripping from historical transactions)
  const [deletingTag, setDeletingTag] = useState<string | null>(null);
  const [stripFromHistory, setStripFromHistory] = useState(false);
  const [removingTag, setRemovingTag] = useState(false);

  const tagUsageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tx of transactions) {
      for (const t of tx.tags) {
        const key = t.toLowerCase();
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return counts;
  }, [transactions]);

  function openNewRule() {
    setEditingRule(null);
    setWhenText("");
    setThenText("");
    setEnabled(true);
    setRuleError(null);
    setRuleModalOpen(true);
  }

  function openEditRule(rule: RuleRecord) {
    setEditingRule(rule);
    setWhenText(rule.whenText);
    setThenText(rule.thenText);
    setEnabled(rule.enabled);
    setRuleError(null);
    setRuleModalOpen(true);
  }

  async function handleSaveRule(e: FormEvent) {
    e.preventDefault();
    setRuleError(null);
    if (!whenText.trim() || !thenText.trim()) {
      setRuleError("Both the When condition and Then action are required.");
      return;
    }
    setSavingRule(true);
    try {
      const nextRule: RuleRecord = {
        id: editingRule?.id ?? crypto.randomUUID(),
        whenText: whenText.trim(),
        thenText: thenText.trim(),
        enabled,
        createdAt: editingRule?.createdAt ?? new Date().toISOString(),
      };
      const updated = editingRule
        ? rules.map((r) => (r.id === editingRule.id ? nextRule : r))
        : [...rules, nextRule];
      await updatePreferences({ rules: updated });
      notify("success", editingRule ? "Updated rule." : "Created rule.");
      setRuleModalOpen(false);
    } catch (err) {
      setRuleError(err instanceof Error ? err.message : "Failed to save rule.");
    } finally {
      setSavingRule(false);
    }
  }

  async function handleToggleRule(rule: RuleRecord) {
    try {
      const updated = rules.map((r) =>
        r.id === rule.id ? { ...r, enabled: !r.enabled } : r
      );
      await updatePreferences({ rules: updated });
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to update rule."
      );
    }
  }

  async function handleDeleteRule(rule: RuleRecord) {
    if (!window.confirm(`Delete rule "When ${rule.whenText} then ${rule.thenText}"?`)) {
      return;
    }
    try {
      await updatePreferences({
        rules: rules.filter((r) => r.id !== rule.id),
      });
      notify("success", "Deleted rule.");
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to delete rule."
      );
    }
  }

  async function handleCreateTag(e: FormEvent) {
    e.preventDefault();
    setTagError(null);
    const cleaned = newTagName.trim();
    if (!cleaned) {
      setTagError("Enter a tag name.");
      return;
    }
    if (tags.some((t) => t.name.toLowerCase() === cleaned.toLowerCase())) {
      setTagError(`Tag "${cleaned}" already exists.`);
      return;
    }
    setSavingTag(true);
    try {
      await updatePreferences({
        tags: [...tags.map((t) => t.name), cleaned],
      });
      notify("success", `Created tag "${cleaned}".`);
      setNewTagName("");
      setTagModalOpen(false);
    } catch (err) {
      setTagError(err instanceof Error ? err.message : "Failed to create tag.");
    } finally {
      setSavingTag(false);
    }
  }

  async function handleConfirmDeleteTag() {
    if (!deletingTag) return;
    setRemovingTag(true);
    try {
      await updatePreferences({
        tags: tags
          .map((t) => t.name)
          .filter((name) => name.toLowerCase() !== deletingTag.toLowerCase()),
        removeTagFromTransactions: stripFromHistory ? deletingTag : undefined,
      });
      notify("success", `Removed tag "${deletingTag}".`);
      setDeletingTag(null);
      setStripFromHistory(false);
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to delete tag."
      );
    } finally {
      setRemovingTag(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Section 15.1: Categorization Rules */}
      <section className="ledger-card p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-[#111827]">
              Categorization rules ({rules.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Enabled rules run automatically on future imports after duplicate detection. Existing historical transactions are never rewritten silently.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewRule}
            className="ledger-btn-primary shrink-0"
          >
            <Plus className="h-4 w-4" />
            Create rule
          </button>
        </div>

        {rules.length === 0 ? (
          <div className="mt-4 rounded-[12px] border border-dashed border-[#D8DCE8] bg-[#F9FAFD] p-6 text-center">
            <Sliders className="mx-auto h-7 w-7 text-[#9CA3AF]" />
            <p className="mt-2 text-sm font-medium text-[#4B5563]">
              No categorization rules yet.
            </p>
            <p className="mt-1 text-xs text-[#6B7280]">
              Create plain-language rules to auto-assign categories or tags on new transactions.
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-[#ECEEF5]">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={() => handleToggleRule(rule)}
                    aria-label={`Enable rule ${rule.whenText}`}
                    className="mt-1 h-4 w-4 rounded border-[#D1D5DB] text-[#6558D3]"
                  />
                  <div className={rule.enabled ? "" : "opacity-60"}>
                    <p className="text-sm text-[#111827]">
                      <span className="font-semibold text-[#6558D3]">When</span>{" "}
                      <span>{rule.whenText}</span>{" "}
                      <span className="font-semibold text-[#6558D3]">then</span>{" "}
                      <span>{rule.thenText}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-[#6B7280]">
                      {rule.enabled ? "Enabled for future imports" : "Disabled"}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditRule(rule)}
                    aria-label={`Edit rule ${rule.whenText}`}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#E6E8F0] text-[#4B5563] hover:bg-[#F6F7FB]"
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteRule(rule)}
                    aria-label={`Delete rule ${rule.whenText}`}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#E6E8F0] text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 15.2: Tag Management */}
      <section className="ledger-card p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-[#111827]">
              Tag management ({tags.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Tags are lightweight, independent labels — creating a tag only requires its name.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setNewTagName("");
              setTagError(null);
              setTagModalOpen(true);
            }}
            className="ledger-btn-secondary shrink-0"
          >
            <Plus className="h-4 w-4" />
            Create tag
          </button>
        </div>

        {tags.length === 0 ? (
          <div className="mt-4 rounded-[12px] border border-dashed border-[#D8DCE8] bg-[#F9FAFD] p-6 text-center">
            <TagIcon className="mx-auto h-7 w-7 text-[#9CA3AF]" />
            <p className="mt-2 text-sm font-medium text-[#4B5563]">
              No tags created yet.
            </p>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2.5">
            {tags.map((tag) => {
              const count = tagUsageCounts.get(tag.name.toLowerCase()) ?? 0;
              return (
                <div
                  key={tag.name}
                  className="inline-flex items-center gap-2 rounded-full border border-[#E6E8F0] bg-[#FAFBFD] py-1.5 pl-3.5 pr-2 text-sm"
                >
                  <span className="font-medium text-[#111827]">{tag.name}</span>
                  <span className="rounded-full bg-[#F0EEFC] px-2 py-0.5 text-xs font-semibold text-[#6558D3]">
                    {count}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDeletingTag(tag.name);
                      setStripFromHistory(false);
                    }}
                    aria-label={`Delete tag ${tag.name}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#6B7280] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Create / Edit Rule Modal */}
      <Modal
        open={ruleModalOpen}
        onClose={() => !savingRule && setRuleModalOpen(false)}
        title={editingRule ? "Edit categorization rule" : "Create rule"}
        description="Define a plain-language merchant/source condition and target category or tag action."
      >
        <form onSubmit={handleSaveRule} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-[#111827]">
              When (merchant or source condition)
            </label>
            <input
              type="text"
              required
              value={whenText}
              onChange={(e) => setWhenText(e.target.value)}
              placeholder='e.g. merchant contains "Coffee" or source is csv'
              className="ledger-input"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-[#111827]">
              Then (category and/or tag action)
            </label>
            <input
              type="text"
              required
              value={thenText}
              onChange={(e) => setThenText(e.target.value)}
              placeholder='e.g. category Dining and tag Personal'
              className="ledger-input"
            />
          </div>

          <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 text-sm font-medium text-[#111827]">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-[#D1D5DB] text-[#6558D3]"
            />
            Enabled for future imports
          </label>

          {ruleError && (
            <div className="flex items-start gap-2 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#991B1B]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{ruleError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={savingRule}
              onClick={() => setRuleModalOpen(false)}
              className="ledger-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingRule}
              className="ledger-btn-primary"
            >
              {savingRule ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save rule"
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Tag Modal (Name Only!) */}
      <Modal
        open={tagModalOpen}
        onClose={() => !savingTag && setTagModalOpen(false)}
        title="Create tag"
        description="Enter a single tag name. No category or extra details required."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreateTag} className="space-y-4">
          <div>
            <label
              htmlFor="rules-new-tag"
              className="mb-1 block text-sm font-medium text-[#111827]"
            >
              Tag name
            </label>
            <input
              id="rules-new-tag"
              type="text"
              required
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              placeholder="Enter tag name"
              className="ledger-input"
            />
          </div>

          {tagError && (
            <div className="flex items-start gap-2 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#991B1B]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{tagError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={savingTag}
              onClick={() => setTagModalOpen(false)}
              className="ledger-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingTag}
              className="ledger-btn-primary"
            >
              {savingTag ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Create tag"
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Tag Confirmation Modal */}
      <Modal
        open={Boolean(deletingTag)}
        onClose={() => !removingTag && setDeletingTag(null)}
        title={`Delete tag "${deletingTag ?? ""}"?`}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-[#4B5563]">
            Removing this tag removes it from future tag pickers. Would you also like to strip it from existing historical transactions?
          </p>

          <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-[12px] border border-[#E6E8F0] bg-[#F9FAFD] p-3 text-sm text-[#111827]">
            <input
              type="checkbox"
              checked={stripFromHistory}
              onChange={(e) => setStripFromHistory(e.target.checked)}
              className="h-4 w-4 rounded border-[#D1D5DB] text-[#DC2626]"
            />
            <span>Also strip &quot;{deletingTag}&quot; from historical transactions</span>
          </label>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={removingTag}
              onClick={() => setDeletingTag(null)}
              className="ledger-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={removingTag}
              onClick={handleConfirmDeleteTag}
              className="ledger-btn-danger"
            >
              {removingTag ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete tag"
              )}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
