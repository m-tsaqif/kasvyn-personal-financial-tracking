"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Check, Loader2, Plus } from "lucide-react";
import { Modal } from "./Modal";
import { useKasvyn } from "../KasvynProvider";
import type { TransactionRecord } from "@/lib/types";

interface TagPickerModalProps {
  transaction: TransactionRecord | null;
  onClose: () => void;
}

/**
 * Section 7.2: Tag-only modal opened from `+` at the end of a transaction row's tags.
 * Never asks the user to create or select a category, rule, or color.
 */
export function TagPickerModal({ transaction, onClose }: TagPickerModalProps) {
  const { state, patchTransaction, notify } = useKasvyn();
  const [selected, setSelected] = useState<string[]>([]);
  const [newTagName, setNewTagName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const globalTags = state?.tags.map((t) => t.name) ?? [];

  useEffect(() => {
    if (!transaction) return;
    setSelected([...transaction.tags]);
    setNewTagName("");
    setError(null);
    setSaving(false);
  }, [transaction]);

  const combinedOptions = Array.from(
    new Map(
      [...globalTags, ...selected].map((t) => [t.toLowerCase(), t])
    ).values()
  ).sort((a, b) => a.localeCompare(b));

  function toggleTag(name: string) {
    setSelected((prev) =>
      prev.some((t) => t.toLowerCase() === name.toLowerCase())
        ? prev.filter((t) => t.toLowerCase() !== name.toLowerCase())
        : [...prev, name]
    );
  }

  function handleAddLocalNewTag() {
    const cleaned = newTagName.trim();
    if (!cleaned) return;
    if (!selected.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
      setSelected((prev) => [...prev, cleaned]);
    }
    setNewTagName("");
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!transaction) return;
    setError(null);
    setSaving(true);

    const finalTags = [...selected];
    const pending = newTagName.trim();
    if (
      pending &&
      !finalTags.some((t) => t.toLowerCase() === pending.toLowerCase())
    ) {
      finalTags.push(pending);
    }

    try {
      await patchTransaction(transaction.id, { tags: finalTags });
      notify("success", `Updated tags for ${transaction.merchant}.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save tags.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={Boolean(transaction)}
      onClose={() => !saving && onClose()}
      title="Edit transaction tags"
      description={
        transaction
          ? `Select existing tags or create a new tag for ${transaction.merchant}.`
          : undefined
      }
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div>
          <label
            htmlFor="tag-picker-new"
            className="mb-1.5 block text-sm font-medium text-[#111827]"
          >
            Create a new tag
          </label>
          <div className="flex gap-2">
            <input
              id="tag-picker-new"
              type="text"
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddLocalNewTag();
                }
              }}
              placeholder="Type a tag name"
              className="ledger-input"
            />
            <button
              type="button"
              onClick={handleAddLocalNewTag}
              className="ledger-btn-secondary shrink-0 px-3.5"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </div>
          <p className="mt-1 text-xs text-[#6B7280]">
            Only a tag name is required — no category or extra metadata needed.
          </p>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-[#111827]">
            Available tags
          </p>
          {combinedOptions.length === 0 ? (
            <p className="rounded-[12px] border border-[#E6E8F0] bg-[#F9FAFB] p-3 text-sm text-[#6B7280]">
              No tags created yet. Type a name above to add your first tag.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {combinedOptions.map((tag) => {
                const isSelected = selected.some(
                  (t) => t.toLowerCase() === tag.toLowerCase()
                );
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
                      isSelected
                        ? "border-[#6558D3] bg-[#F0EEFC] text-[#6558D3]"
                        : "border-[#E6E8F0] bg-white text-[#374151] hover:border-[#6558D3]/50"
                    }`}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5" />}
                    {tag}
                  </button>
                );
              })}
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
            onClick={onClose}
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
              "Save tags"
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
