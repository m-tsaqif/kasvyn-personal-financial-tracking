"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  FolderOpen,
  Globe,
  Landmark,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useKasvyn } from "../KasvynProvider";
import { Modal } from "../modals/Modal";
import { formatCurrency, formatDateTimeInTimezone } from "@/lib/format";
import { CURRENCY_OPTIONS, type CurrencyCode } from "@/lib/types";

const COMMON_TIMEZONES = [
  "Asia/Jakarta",
  "Asia/Makassar",
  "Asia/Jayapura",
  "Asia/Singapore",
  "UTC",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
  "Australia/Sydney",
];

export function SettingsView() {
  const {
    state,
    updatePreferences,
    wipeAllData,
    notify,
    updateInfo,
    checkingUpdates,
    checkForUpdates,
    setUpdatePopupOpen,
  } = useKasvyn();
  const settings = state!.settings;
  const tags = state!.tags;

  // Net worth
  const [assetsInput, setAssetsInput] = useState(String(settings.assetsTotal));
  const [liabilitiesInput, setLiabilitiesInput] = useState(
    String(settings.liabilitiesTotal)
  );
  const [savingNetWorth, setSavingNetWorth] = useState(false);

  // Currency & Timezone
  const [currency, setCurrency] = useState<CurrencyCode>(settings.currency);
  const [timezone, setTimezone] = useState(settings.timezone);
  const [savingLocale, setSavingLocale] = useState(false);

  // Managed lists
  const [newCategory, setNewCategory] = useState("");
  const [newTag, setNewTag] = useState("");
  const [newAccount, setNewAccount] = useState("");
  const [listError, setListError] = useState<string | null>(null);
  const [savingList, setSavingList] = useState<string | null>(null);

  // Danger zone wipe modal
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeTyped, setWipeTyped] = useState("");
  const [wiping, setWiping] = useState(false);
  const [wipeError, setWipeError] = useState<string | null>(null);

  useEffect(() => {
    setAssetsInput(String(settings.assetsTotal));
    setLiabilitiesInput(String(settings.liabilitiesTotal));
    setCurrency(settings.currency);
    setTimezone(settings.timezone);
  }, [
    settings.assetsTotal,
    settings.liabilitiesTotal,
    settings.currency,
    settings.timezone,
  ]);

  const parsedAssets = Number(assetsInput) || 0;
  const parsedLiabilities = Number(liabilitiesInput) || 0;
  const previewNetWorth = parsedAssets - parsedLiabilities;

  async function handleSaveNetWorth(e: FormEvent) {
    e.preventDefault();
    const a = Number(assetsInput);
    const l = Number(liabilitiesInput);
    if (!Number.isFinite(a) || a < 0 || !Number.isFinite(l) || l < 0) {
      notify("error", "Assets and liabilities must be non-negative numbers.");
      return;
    }
    setSavingNetWorth(true);
    try {
      await updatePreferences({
        assetsTotal: a,
        liabilitiesTotal: l,
        netWorthConfigured: true,
      });
      notify("success", "Saved Net Worth totals.");
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to save Net Worth."
      );
    } finally {
      setSavingNetWorth(false);
    }
  }

  async function handleResetNetWorth() {
    setSavingNetWorth(true);
    try {
      await updatePreferences({
        assetsTotal: 0,
        liabilitiesTotal: 0,
        netWorthConfigured: false,
      });
      notify("info", "Reset Net Worth back to Not set.");
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to reset Net Worth."
      );
    } finally {
      setSavingNetWorth(false);
    }
  }

  async function handleSaveLocale(e: FormEvent) {
    e.preventDefault();
    setSavingLocale(true);
    try {
      await updatePreferences({ currency, timezone });
      notify("success", `Updated display currency (${currency}) and timezone (${timezone}).`);
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to save locale preferences."
      );
    } finally {
      setSavingLocale(false);
    }
  }

  async function handleAddCategory(e: FormEvent) {
    e.preventDefault();
    setListError(null);
    const cleaned = newCategory.trim();
    if (!cleaned) return;
    if (
      settings.categories.some((c) => c.toLowerCase() === cleaned.toLowerCase())
    ) {
      setListError(`Category "${cleaned}" already exists.`);
      return;
    }
    setSavingList("category");
    try {
      await updatePreferences({ categories: [...settings.categories, cleaned] });
      setNewCategory("");
      notify("success", `Added category "${cleaned}".`);
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to add category.");
    } finally {
      setSavingList(null);
    }
  }

  async function handleRemoveCategory(cat: string) {
    setListError(null);
    if (settings.categories.length <= 1) {
      setListError("At least one category must remain available for forms.");
      return;
    }
    if (
      !window.confirm(
        `Remove category "${cat}" from future pickers? Existing transactions will keep their historical label.`
      )
    ) {
      return;
    }
    setSavingList("category");
    try {
      await updatePreferences({
        categories: settings.categories.filter((c) => c !== cat),
      });
      notify("success", `Removed category "${cat}".`);
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to remove category.");
    } finally {
      setSavingList(null);
    }
  }

  async function handleAddTag(e: FormEvent) {
    e.preventDefault();
    setListError(null);
    const cleaned = newTag.trim();
    if (!cleaned) return;
    if (tags.some((t) => t.name.toLowerCase() === cleaned.toLowerCase())) {
      setListError(`Tag "${cleaned}" already exists.`);
      return;
    }
    setSavingList("tag");
    try {
      await updatePreferences({
        tags: [...tags.map((t) => t.name), cleaned],
      });
      setNewTag("");
      notify("success", `Added tag "${cleaned}".`);
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to add tag.");
    } finally {
      setSavingList(null);
    }
  }

  async function handleRemoveTag(tagName: string) {
    setListError(null);
    if (
      !window.confirm(
        `Remove tag "${tagName}" from future selectors? Historical transactions keep existing tags unless stripped on the Rules page.`
      )
    ) {
      return;
    }
    setSavingList("tag");
    try {
      await updatePreferences({
        tags: tags.map((t) => t.name).filter((n) => n !== tagName),
      });
      notify("success", `Removed tag "${tagName}".`);
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to remove tag.");
    } finally {
      setSavingList(null);
    }
  }

  async function handleAddAccount(e: FormEvent) {
    e.preventDefault();
    setListError(null);
    const cleaned = newAccount.trim();
    if (!cleaned) return;
    if (
      settings.accounts.some((a) => a.toLowerCase() === cleaned.toLowerCase())
    ) {
      setListError(`Account "${cleaned}" already exists.`);
      return;
    }
    setSavingList("account");
    try {
      await updatePreferences({ accounts: [...settings.accounts, cleaned] });
      setNewAccount("");
      notify("success", `Added account "${cleaned}".`);
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to add account.");
    } finally {
      setSavingList(null);
    }
  }

  async function handleRemoveAccount(acc: string) {
    setListError(null);
    if (
      !window.confirm(
        `Remove account "${acc}" from future pickers? Existing transactions will keep their historical account label.`
      )
    ) {
      return;
    }
    setSavingList("account");
    try {
      await updatePreferences({
        accounts: settings.accounts.filter((a) => a !== acc),
      });
      notify("success", `Removed account "${acc}".`);
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to remove account.");
    } finally {
      setSavingList(null);
    }
  }

  async function handleRestoreIgnored() {
    try {
      await updatePreferences({ dismissedPatterns: [] });
      notify("success", "Restored all ignored recurring & subscription suggestions.");
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to restore ignored suggestions."
      );
    }
  }

  async function handleEraseAllData(e: FormEvent) {
    e.preventDefault();
    if (wipeTyped !== "DELETE") return;
    setWipeError(null);
    setWiping(true);
    try {
      const res = await wipeAllData();
      setWipeOpen(false);
      setWipeTyped("");
      notify(
        "success",
        `All Kasvyn data erased (${res.deletedObjectsCount} stored file copy deleted). Drive reset timestamp recorded.`
      );
    } catch (err) {
      setWipeError(
        err instanceof Error ? err.message : "Failed to erase Kasvyn data."
      );
    } finally {
      setWiping(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 16.1 Net Worth Setup */}
      <section id="net-worth" className="ledger-card p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#F0EEFC] text-[#6558D3]">
            <Landmark className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[#111827]">
              Net worth setup
            </h2>
            <p className="mt-0.5 text-sm text-[#4B5563]">
              Net Worth is calculated as <strong>total assets − total liabilities</strong>. It is not calculated from monthly income minus expenses.
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveNetWorth} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="settings-assets"
                className="mb-1 block text-sm font-medium text-[#111827]"
              >
                Total assets ({settings.currency})
              </label>
              <input
                id="settings-assets"
                type="number"
                step="any"
                min="0"
                required
                value={assetsInput}
                onChange={(e) => setAssetsInput(e.target.value)}
                className="ledger-input"
              />
            </div>

            <div>
              <label
                htmlFor="settings-liabilities"
                className="mb-1 block text-sm font-medium text-[#111827]"
              >
                Total liabilities ({settings.currency})
              </label>
              <input
                id="settings-liabilities"
                type="number"
                step="any"
                min="0"
                required
                value={liabilitiesInput}
                onChange={(e) => setLiabilitiesInput(e.target.value)}
                className="ledger-input"
              />
            </div>

            <div className="flex flex-col justify-center rounded-[12px] border border-[#E6E8F0] bg-[#F9FAFD] px-4 py-2.5">
              <span className="text-xs font-medium text-[#6B7280]">
                Live preview (Assets − Liabilities)
              </span>
              <span className="mt-0.5 text-lg font-bold text-[#111827] tabular-nums">
                {formatCurrency(previewNetWorth, settings.currency)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={savingNetWorth}
              className="ledger-btn-primary"
            >
              {savingNetWorth ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save net worth"
              )}
            </button>
            {settings.netWorthConfigured && (
              <button
                type="button"
                disabled={savingNetWorth}
                onClick={handleResetNetWorth}
                className="ledger-btn-secondary"
              >
                Reset to Not set
              </button>
            )}
          </div>
        </form>
      </section>

      {/* Currency & Timezone */}
      <section className="ledger-card p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#DBEAFE] text-[#1D4ED8]">
            <Globe className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[#111827]">
              Currency &amp; timezone
            </h2>
            <p className="mt-0.5 text-sm text-[#4B5563]">
              Controls currency display formatting and date boundaries for periods and the daily 08:00 sync.
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveLocale} className="mt-4 flex flex-wrap items-end gap-4">
          <div className="min-w-[240px] flex-1">
            <label
              htmlFor="settings-currency"
              className="mb-1 block text-sm font-medium text-[#111827]"
            >
              Display currency
            </label>
            <select
              id="settings-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="ledger-input"
            >
              {CURRENCY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-[220px] flex-1">
            <label
              htmlFor="settings-timezone"
              className="mb-1 block text-sm font-medium text-[#111827]"
            >
              Timezone
            </label>
            <select
              id="settings-timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="ledger-input"
            >
              {Array.from(new Set([timezone, ...COMMON_TIMEZONES])).map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={savingLocale}
            className="ledger-btn-primary"
          >
            {savingLocale ? "Saving..." : "Save locale"}
          </button>
        </form>
      </section>

      {/* 16.2 Managed Categories, Tags, and Accounts (Independent Sections) */}
      {listError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-sm text-[#991B1B]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{listError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Categories */}
        <section className="ledger-card p-5">
          <h2 className="text-base font-semibold text-[#111827]">
            Managed categories ({settings.categories.length})
          </h2>
          <p className="mt-0.5 text-xs text-[#6B7280]">
            Lookup definitions only. Removing a category keeps historical labels on past transactions.
          </p>

          <form onSubmit={handleAddCategory} className="mt-3 flex gap-2">
            <input
              type="text"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="New category name"
              aria-label="New category name"
              className="ledger-input"
            />
            <button
              type="submit"
              disabled={savingList === "category"}
              className="ledger-btn-secondary shrink-0 px-3"
            >
              <Plus className="h-4 w-4" />
            </button>
          </form>

          <ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
            {settings.categories.map((cat) => (
              <li
                key={cat}
                className="flex items-center justify-between gap-2 rounded-[10px] border border-[#ECEEF5] px-3 py-2 text-sm"
              >
                <span className="truncate text-[#111827]">{cat}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveCategory(cat)}
                  aria-label={`Remove category ${cat}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* Tags */}
        <section className="ledger-card p-5">
          <h2 className="text-base font-semibold text-[#111827]">
            Managed tags ({tags.length})
          </h2>
          <p className="mt-0.5 text-xs text-[#6B7280]">
            Independent from categories and accounts. Adding a tag requires only its name.
          </p>

          <form onSubmit={handleAddTag} className="mt-3 flex gap-2">
            <input
              type="text"
              value={newTag}
              onChange={(e) => setNewTag(e.target.value)}
              placeholder="New tag name"
              aria-label="New tag name"
              className="ledger-input"
            />
            <button
              type="submit"
              disabled={savingList === "tag"}
              className="ledger-btn-secondary shrink-0 px-3"
            >
              <Plus className="h-4 w-4" />
            </button>
          </form>

          {tags.length === 0 ? (
            <p className="mt-4 text-xs text-[#6B7280]">No tags defined yet.</p>
          ) : (
            <ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
              {tags.map((tag) => (
                <li
                  key={tag.name}
                  className="flex items-center justify-between gap-2 rounded-[10px] border border-[#ECEEF5] px-3 py-2 text-sm"
                >
                  <span className="truncate text-[#111827]">{tag.name}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag.name)}
                    aria-label={`Remove tag ${tag.name}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Accounts */}
        <section className="ledger-card p-5">
          <h2 className="text-base font-semibold text-[#111827]">
            Managed accounts ({settings.accounts.length})
          </h2>
          <p className="mt-0.5 text-xs text-[#6B7280]">
            Account picker names only (no automatic balances).
          </p>

          <form onSubmit={handleAddAccount} className="mt-3 flex gap-2">
            <input
              type="text"
              value={newAccount}
              onChange={(e) => setNewAccount(e.target.value)}
              placeholder="New account name"
              aria-label="New account name"
              className="ledger-input"
            />
            <button
              type="submit"
              disabled={savingList === "account"}
              className="ledger-btn-secondary shrink-0 px-3"
            >
              <Plus className="h-4 w-4" />
            </button>
          </form>

          {settings.accounts.length === 0 ? (
            <p className="mt-4 text-xs text-[#C2410C]">
              No accounts configured. Add one above so it can be chosen when adding entries.
            </p>
          ) : (
            <ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
              {settings.accounts.map((acc) => (
                <li
                  key={acc}
                  className="flex items-center justify-between gap-2 rounded-[10px] border border-[#ECEEF5] px-3 py-2 text-sm"
                >
                  <span className="truncate text-[#111827]">{acc}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveAccount(acc)}
                    aria-label={`Remove account ${acc}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* 16.3 Automatic Detection Settings */}
      <section className="ledger-card p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-[#111827]">
              Automatic recurring &amp; subscription detection
            </h2>
            <p className="mt-1 text-sm text-[#4B5563]">
              Kasvyn detects recurring expenses only from real repeated transactions with matching intervals and stable amounts. Suggestions are never confirmed automatically.
            </p>
            <p className="mt-1.5 text-xs text-[#6B7280]">
              Ignored suggestions currently hidden:{" "}
              <strong className="text-[#111827]">
                {settings.dismissedPatterns.length}
              </strong>
            </p>
          </div>
          <button
            type="button"
            disabled={settings.dismissedPatterns.length === 0}
            onClick={handleRestoreIgnored}
            className="ledger-btn-secondary shrink-0"
          >
            <RotateCcw className="h-4 w-4" />
            Restore ignored suggestions
          </button>
        </div>
      </section>

      {/* 16.4 Google Drive Sync Settings */}
      <section className="ledger-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#DBEAFE] text-[#1D4ED8]">
              <FolderOpen className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-[#111827]">
                Google Drive sync settings
              </h2>
              <p className="mt-0.5 text-sm text-[#4B5563]">
                Add any receipt, CSV, statement, invoice, or supported document to{" "}
                <strong>{settings.driveFolder.folderName}</strong> and Kasvyn checks it automatically at{" "}
                <strong>08:00 daily ({settings.timezone})</strong>.
              </p>
            </div>
          </div>

          {settings.driveFolder.folderUrl && (
            <a
              href={settings.driveFolder.folderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ledger-btn-secondary text-xs"
            >
              Open folder
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 rounded-[12px] bg-[#F9FAFD] p-4 text-xs sm:grid-cols-4">
          <div>
            <dt className="text-[#6B7280]">Schedule</dt>
            <dd className="mt-0.5 font-semibold text-[#111827]">
              Daily 08:00 ({settings.timezone})
            </dd>
          </div>
          <div>
            <dt className="text-[#6B7280]">Last sync</dt>
            <dd className="mt-0.5 font-semibold text-[#111827]">
              {formatDateTimeInTimezone(
                settings.driveSync.lastSyncedAt,
                settings.timezone
              )}
            </dd>
          </div>
          <div>
            <dt className="text-[#6B7280]">Status</dt>
            <dd className="mt-0.5 font-semibold capitalize text-[#111827]">
              {settings.driveSync.status}
            </dd>
          </div>
          <div>
            <dt className="text-[#6B7280]">Last counts</dt>
            <dd className="mt-0.5 font-semibold text-[#111827]">
              {settings.driveSync.importedCount} new · {settings.driveSync.duplicateCount} dup ·{" "}
              {settings.driveSync.reviewCount} review
            </dd>
          </div>
        </dl>

        {settings.driveSync.errors.length > 0 && (
          <div className="mt-3 rounded-[10px] border border-[#FED7AA] bg-[#FFF7ED] p-3 text-xs text-[#9A3412]">
            {settings.driveSync.errors.map((e, i) => (
              <p key={i}>{e}</p>
            ))}
          </div>
        )}
      </section>

      {/* App Version & Upstream Updates */}
      <section className="ledger-card p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#F0EEFC] text-[#6558D3]">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-[#111827]">
                App version &amp; updates
              </h2>
              <p className="mt-0.5 text-sm text-[#4B5563]">
                Installed version:{" "}
                <strong className="text-[#111827]">
                  v{updateInfo?.currentVersion ?? "1.0.0"}
                </strong>
                {updateInfo?.checked && (
                  <>
                    {" · "}
                    {updateInfo.updateAvailable && updateInfo.latestVersion ? (
                      <span className="font-semibold text-[#15803D]">
                        Update available: v{updateInfo.latestVersion}
                      </span>
                    ) : (
                      <span className="text-[#6B7280]">Up to date</span>
                    )}
                  </>
                )}
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                Upstream releases tracked from{" "}
                <a
                  href={`https://github.com/${
                    updateInfo?.repo ??
                    "m-tsaqif/kasvyn-personal-financial-tracking"
                  }/releases`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-[#6558D3] hover:underline"
                >
                  {updateInfo?.repo ??
                    "m-tsaqif/kasvyn-personal-financial-tracking"}
                </a>
                .
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {updateInfo?.updateAvailable && (
              <button
                type="button"
                onClick={() => setUpdatePopupOpen(true)}
                className="ledger-btn-primary text-xs"
              >
                View update
              </button>
            )}
            <button
              type="button"
              disabled={checkingUpdates}
              onClick={async () => {
                const res = await checkForUpdates(true);
                if (!res || !res.checked) {
                  notify(
                    "info",
                    res?.error ||
                      "Could not reach GitHub releases right now. Try again later."
                  );
                } else if (res.updateAvailable && res.latestVersion) {
                  setUpdatePopupOpen(true);
                } else {
                  notify(
                    "success",
                    `Kasvyn v${res.currentVersion} is up to date.`
                  );
                }
              }}
              className="ledger-btn-secondary shrink-0 text-xs"
            >
              {checkingUpdates ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Checking...
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" />
                  Check for updates
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* 16.5 Danger Zone */}
      <section className="rounded-[16px] border border-[#FECACA] bg-[#FEF2F2]/60 p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#FEE2E2] text-[#DC2626]">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-[#991B1B]">
                Danger zone
              </h2>
              <p className="mt-0.5 text-sm text-[#7F1D1D]">
                Permanently erase all transactions, budgets, goals, rules, tags, and stored document copies from Kasvyn. Your original Google Drive files remain untouched and will not be reimported.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setWipeTyped("");
              setWipeError(null);
              setWipeOpen(true);
            }}
            className="ledger-btn-danger shrink-0"
          >
            <AlertTriangle className="h-4 w-4" />
            Erase all Kasvyn data
          </button>
        </div>
      </section>

      {/* Erase Confirmation Modal */}
      <Modal
        open={wipeOpen}
        onClose={() => !wiping && setWipeOpen(false)}
        title="Erase all Kasvyn data"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleEraseAllData} className="space-y-4">
          <div className="rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-sm text-[#991B1B]">
            <p className="font-semibold">This action cannot be undone.</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
              <li>
                All database records (transactions, budgets, goals, recurring entries, subscriptions, rules, tags, and document metadata) and stored file copies in private cloud storage will be deleted.
              </li>
              <li>
                Original files inside your Google Drive inbox will remain intact and will NOT be reimported automatically after this reset.
              </li>
            </ul>
          </div>

          <div>
            <label
              htmlFor="wipe-confirm-input"
              className="mb-1.5 block text-sm font-medium text-[#111827]"
            >
              Type <strong>DELETE</strong> to confirm
            </label>
            <input
              id="wipe-confirm-input"
              type="text"
              autoComplete="off"
              value={wipeTyped}
              onChange={(e) => setWipeTyped(e.target.value)}
              placeholder="DELETE"
              className="ledger-input"
            />
          </div>

          {wipeError && (
            <div className="flex items-start gap-2 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#991B1B]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{wipeError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={wiping}
              onClick={() => setWipeOpen(false)}
              className="ledger-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={wipeTyped !== "DELETE" || wiping}
              className="ledger-btn-danger"
            >
              {wiping ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Erasing...
                </>
              ) : (
                "Erase all Kasvyn data"
              )}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
