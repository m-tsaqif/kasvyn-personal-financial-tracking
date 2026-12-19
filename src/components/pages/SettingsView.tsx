"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Edit2,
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
import {
  computeNetWorthBreakdown,
  formatCurrency,
  formatDateTimeInTimezone,
} from "@/lib/format";
import {
  ASSET_CATEGORIES,
  CURRENCY_OPTIONS,
  LIABILITY_CATEGORIES,
  type CurrencyCode,
  type NetWorthItem,
  type NetWorthItemType,
} from "@/lib/types";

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

  // Net worth itemized management (linked directly to Managed accounts)
  const netWorthItems = settings.netWorthItems ?? [];
  const nwBreakdown = computeNetWorthBreakdown(netWorthItems);
  const [nwModalOpen, setNwModalOpen] = useState(false);
  const [editingNwItem, setEditingNwItem] = useState<NetWorthItem | null>(null);
  const [nwType, setNwType] = useState<NetWorthItemType>("asset");
  const [nwName, setNwName] = useState("");
  const [nwCategory, setNwCategory] = useState(
    settings.accounts[0] ?? ASSET_CATEGORIES[0]
  );
  const [nwAmount, setNwAmount] = useState("");
  const [nwNote, setNwNote] = useState("");
  const [nwError, setNwError] = useState<string | null>(null);
  const [savingNetWorth, setSavingNetWorth] = useState(false);

  const otherAssetFallbackCategories = ASSET_CATEGORIES.filter(
    (c) => !settings.accounts.some((a) => a.toLowerCase() === c.toLowerCase())
  );
  const otherLiabilityFallbackCategories = LIABILITY_CATEGORIES.filter(
    (c) => !settings.accounts.some((a) => a.toLowerCase() === c.toLowerCase())
  );
  const unconfiguredManagedAccounts = settings.accounts.filter(
    (acc) =>
      !netWorthItems.some(
        (item) => item.category.toLowerCase() === acc.toLowerCase()
      )
  );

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
    setCurrency(settings.currency);
    setTimezone(settings.timezone);
  }, [settings.currency, settings.timezone]);

  const displayedAssetsTotal =
    netWorthItems.length > 0 ? nwBreakdown.assetsTotal : settings.assetsTotal;
  const displayedLiabilitiesTotal =
    netWorthItems.length > 0
      ? nwBreakdown.liabilitiesTotal
      : settings.liabilitiesTotal;
  const displayedNetWorth = displayedAssetsTotal - displayedLiabilitiesTotal;

  function openNewNetWorthItem(
    defaultType: NetWorthItemType = "asset",
    presetAccount?: string
  ) {
    setEditingNwItem(null);
    setNwType(defaultType);
    const chosenAccount =
      presetAccount ??
      (defaultType === "asset"
        ? unconfiguredManagedAccounts[0] ??
          settings.accounts[0] ??
          ASSET_CATEGORIES[0]
        : settings.accounts[0] ?? LIABILITY_CATEGORIES[0]);
    setNwCategory(chosenAccount);
    setNwName("");
    setNwAmount("");
    setNwNote("");
    setNwError(null);
    setNwModalOpen(true);
  }

  function openEditNetWorthItem(item: NetWorthItem) {
    setEditingNwItem(item);
    setNwType(item.type);
    setNwCategory(item.category);
    setNwName(item.name === item.category ? "" : item.name);
    setNwAmount(String(item.amount));
    setNwNote(item.note ?? "");
    setNwError(null);
    setNwModalOpen(true);
  }

  async function handleSaveNetWorthItem(e: FormEvent) {
    e.preventDefault();
    setNwError(null);
    const amt = Number(nwAmount);
    const resolvedAccount =
      nwCategory.trim() ||
      settings.accounts[0] ||
      (nwType === "liability" ? "Other Liabilities" : "Other Assets");
    const resolvedName = nwName.trim() || resolvedAccount;

    if (!resolvedAccount || !Number.isFinite(amt) || amt < 0) {
      setNwError("Select an account and enter a non-negative balance.");
      return;
    }

    setSavingNetWorth(true);
    try {
      const nextItem: NetWorthItem = {
        id: editingNwItem?.id ?? crypto.randomUUID(),
        name: resolvedName,
        type: nwType,
        category: resolvedAccount,
        amount: Math.round(amt * 100) / 100,
        note: nwNote.trim() || null,
      };
      const updatedItems = editingNwItem
        ? netWorthItems.map((it) => (it.id === editingNwItem.id ? nextItem : it))
        : [...netWorthItems, nextItem];
      await updatePreferences({ netWorthItems: updatedItems });
      notify(
        "success",
        editingNwItem
          ? `Updated balance for "${nextItem.category}".`
          : `Saved balance for "${nextItem.category}".`
      );
      setNwModalOpen(false);
    } catch (err) {
      setNwError(
        err instanceof Error ? err.message : "Failed to save net worth entry."
      );
    } finally {
      setSavingNetWorth(false);
    }
  }

  async function handleDeleteNetWorthItem(item: NetWorthItem) {
    if (!window.confirm(`Remove "${item.name}" from Net Worth?`)) return;
    setSavingNetWorth(true);
    try {
      const updatedItems = netWorthItems.filter((it) => it.id !== item.id);
      await updatePreferences({
        netWorthItems: updatedItems,
        netWorthConfigured: updatedItems.length > 0,
      });
      notify("success", `Removed "${item.name}".`);
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to remove item."
      );
    } finally {
      setSavingNetWorth(false);
    }
  }

  async function handleResetNetWorth() {
    if (
      !window.confirm(
        "Reset Net Worth back to Not set and clear all saved asset/liability entries?"
      )
    ) {
      return;
    }
    setSavingNetWorth(true);
    try {
      await updatePreferences({
        netWorthItems: [],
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
      {/* 16.1 Net Worth Setup (Categorized Assets & Liabilities) */}
      <section id="net-worth" className="ledger-card p-5">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#F0EEFC] text-[#6558D3]">
              <Landmark className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#111827]">
                Net worth setup (by managed account)
              </h2>
              <p className="mt-0.5 max-w-2xl text-sm text-[#4B5563]">
                Net Worth is calculated as{" "}
                <strong>total assets − total liabilities</strong>. Assign
                balances to your Managed accounts below to visualize your
                breakdown on the Dashboard.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {settings.netWorthConfigured && (
              <button
                type="button"
                disabled={savingNetWorth}
                onClick={handleResetNetWorth}
                className="ledger-btn-secondary whitespace-nowrap px-4 text-sm"
              >
                Reset
              </button>
            )}
            <button
              type="button"
              disabled={savingNetWorth}
              onClick={() => openNewNetWorthItem("asset")}
              className="ledger-btn-primary whitespace-nowrap px-4 text-sm"
            >
              <Plus className="h-4 w-4 shrink-0" />
              Add asset / liability
            </button>
          </div>
        </div>

        {/* Live Totals Strip */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-[12px] border border-[#E6E8F0] bg-[#F9FAFD] px-4 py-3">
            <span className="text-xs font-medium text-[#6B7280]">
              Total assets
            </span>
            <p className="mt-0.5 text-lg font-bold text-[#15803D] tabular-nums">
              {settings.netWorthConfigured
                ? formatCurrency(displayedAssetsTotal, settings.currency)
                : "Not set"}
            </p>
          </div>
          <div className="rounded-[12px] border border-[#E6E8F0] bg-[#F9FAFD] px-4 py-3">
            <span className="text-xs font-medium text-[#6B7280]">
              Total liabilities
            </span>
            <p className="mt-0.5 text-lg font-bold text-[#C2410C] tabular-nums">
              {settings.netWorthConfigured
                ? formatCurrency(displayedLiabilitiesTotal, settings.currency)
                : "Not set"}
            </p>
          </div>
          <div className="rounded-[12px] border border-[#DDD6FE] bg-[#F0EEFC]/60 px-4 py-3">
            <span className="text-xs font-medium text-[#6558D3]">
              Net worth (Assets − Liabilities)
            </span>
            <p className="mt-0.5 text-lg font-bold text-[#111827] tabular-nums">
              {settings.netWorthConfigured
                ? formatCurrency(displayedNetWorth, settings.currency)
                : "Not set"}
            </p>
          </div>
        </div>

        {/* Quick-add pills for Managed accounts without a balance yet */}
        {unconfiguredManagedAccounts.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-[12px] border border-[#E6E8F0] bg-[#FAFBFD] px-3.5 py-2.5">
            <span className="text-xs font-medium text-[#4B5563]">
              Quick set balance for your managed accounts:
            </span>
            {unconfiguredManagedAccounts.map((acc) => (
              <button
                key={acc}
                type="button"
                onClick={() => openNewNetWorthItem("asset", acc)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-[#DDD6FE] bg-white px-3 py-1 text-xs font-semibold text-[#6558D3] transition hover:bg-[#F0EEFC]"
              >
                <Plus className="h-3.5 w-3.5" />
                {acc}
              </button>
            ))}
          </div>
        )}

        {/* Itemized Assets & Liabilities Lists */}
        {netWorthItems.length === 0 ? (
          <div className="mt-4 rounded-[12px] border border-dashed border-[#D8DCE8] bg-[#F9FAFD] p-5 text-sm text-[#4B5563]">
            {settings.netWorthConfigured ? (
              <p>
                You currently have lump-sum totals saved without an account
                breakdown. Click one of your managed accounts above or{" "}
                <strong>Add asset / liability</strong> to visualize your Net
                Worth by account on the Dashboard.
              </p>
            ) : (
              <p>
                No account balances set yet. Click a managed account above or{" "}
                <strong>Add asset / liability</strong> to record your starting
                balances.
              </p>
            )}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Assets Column */}
            <div className="rounded-[14px] border border-[#E6E8F0] bg-white p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#111827]">
                  Assets ({netWorthItems.filter((i) => i.type === "asset").length})
                </h3>
                <button
                  type="button"
                  onClick={() => openNewNetWorthItem("asset")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#6558D3] hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add asset
                </button>
              </div>

              {netWorthItems.filter((i) => i.type === "asset").length === 0 ? (
                <p className="text-xs text-[#6B7280]">No assets added yet.</p>
              ) : (
                <ul className="divide-y divide-[#ECEEF5]">
                  {netWorthItems
                    .filter((i) => i.type === "asset")
                    .map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-[#111827]">
                              {item.category}
                            </span>
                            {item.name &&
                              item.name.toLowerCase() !==
                                item.category.toLowerCase() && (
                                <span className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-xs font-medium text-[#15803D]">
                                  {item.name}
                                </span>
                              )}
                          </div>
                          {item.note && (
                            <p className="mt-0.5 truncate text-xs text-[#6B7280]">
                              {item.note}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="mr-1 text-sm font-bold text-[#111827] tabular-nums">
                            {formatCurrency(item.amount, settings.currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => openEditNetWorthItem(item)}
                            aria-label={`Edit ${item.name}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E6E8F0] text-[#4B5563] hover:bg-[#F6F7FB]"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteNetWorthItem(item)}
                            aria-label={`Delete ${item.name}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E6E8F0] text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                </ul>
              )}
            </div>

            {/* Liabilities Column */}
            <div className="rounded-[14px] border border-[#E6E8F0] bg-white p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#111827]">
                  Liabilities (
                  {netWorthItems.filter((i) => i.type === "liability").length})
                </h3>
                <button
                  type="button"
                  onClick={() => openNewNetWorthItem("liability")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#C2410C] hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add liability
                </button>
              </div>

              {netWorthItems.filter((i) => i.type === "liability").length ===
              0 ? (
                <p className="text-xs text-[#6B7280]">
                  No liabilities recorded.
                </p>
              ) : (
                <ul className="divide-y divide-[#ECEEF5]">
                  {netWorthItems
                    .filter((i) => i.type === "liability")
                    .map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-[#111827]">
                              {item.category}
                            </span>
                            {item.name &&
                              item.name.toLowerCase() !==
                                item.category.toLowerCase() && (
                                <span className="rounded-full bg-[#FFEDD5] px-2 py-0.5 text-xs font-medium text-[#C2410C]">
                                  {item.name}
                                </span>
                              )}
                          </div>
                          {item.note && (
                            <p className="mt-0.5 truncate text-xs text-[#6B7280]">
                              {item.note}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="mr-1 text-sm font-bold text-[#C2410C] tabular-nums">
                            {formatCurrency(item.amount, settings.currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => openEditNetWorthItem(item)}
                            aria-label={`Edit ${item.name}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E6E8F0] text-[#4B5563] hover:bg-[#F6F7FB]"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteNetWorthItem(item)}
                            aria-label={`Delete ${item.name}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E6E8F0] text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </div>
        )}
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
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#DBEAFE] text-[#1D4ED8]">
              <FolderOpen className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#111827]">
                Google Drive sync settings
              </h2>
              <p className="mt-0.5 max-w-2xl text-sm text-[#4B5563]">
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
              className="ledger-btn-secondary shrink-0 whitespace-nowrap text-xs"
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
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#F0EEFC] text-[#6558D3]">
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="min-w-0">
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

          <div className="flex shrink-0 items-center gap-2.5">
            {updateInfo?.updateAvailable && (
              <button
                type="button"
                onClick={() => setUpdatePopupOpen(true)}
                className="ledger-btn-primary whitespace-nowrap text-xs"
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

      {/* Add / Edit Net Worth Entry Modal */}
      <Modal
        open={nwModalOpen}
        onClose={() => !savingNetWorth && setNwModalOpen(false)}
        title={
          editingNwItem ? "Edit account balance" : "Add asset or liability"
        }
        description="Assign a balance to one of your Managed accounts to visualize your Net Worth donut chart on the Dashboard."
      >
        <form onSubmit={handleSaveNetWorthItem} className="space-y-4">
          <div
            role="radiogroup"
            aria-label="Entry type"
            className="grid grid-cols-2 gap-1.5 rounded-[12px] bg-[#F3F4F8] p-1"
          >
            <button
              type="button"
              role="radio"
              aria-checked={nwType === "asset"}
              onClick={() => setNwType("asset")}
              className={`min-h-[44px] rounded-[10px] text-sm font-semibold transition ${
                nwType === "asset"
                  ? "bg-white text-[#15803D] shadow-sm"
                  : "text-[#4B5563] hover:text-[#111827]"
              }`}
            >
              Asset
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={nwType === "liability"}
              onClick={() => setNwType("liability")}
              className={`min-h-[44px] rounded-[10px] text-sm font-semibold transition ${
                nwType === "liability"
                  ? "bg-white text-[#C2410C] shadow-sm"
                  : "text-[#4B5563] hover:text-[#111827]"
              }`}
            >
              Liability
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="nw-item-category"
                className="mb-1 block text-sm font-medium text-[#111827]"
              >
                Managed account
              </label>
              <select
                id="nw-item-category"
                value={nwCategory}
                onChange={(e) => setNwCategory(e.target.value)}
                className="ledger-input"
              >
                {settings.accounts.length > 0 && (
                  <optgroup label="Your Managed Accounts">
                    {settings.accounts.map((acc) => (
                      <option key={acc} value={acc}>
                        {acc}
                      </option>
                    ))}
                  </optgroup>
                )}
                {nwCategory &&
                  !settings.accounts.includes(nwCategory) &&
                  !(
                    nwType === "asset"
                      ? otherAssetFallbackCategories
                      : otherLiabilityFallbackCategories
                  ).includes(nwCategory) && (
                    <option value={nwCategory}>{nwCategory}</option>
                  )}
                <optgroup label="Other Categories">
                  {(nwType === "asset"
                    ? otherAssetFallbackCategories
                    : otherLiabilityFallbackCategories
                  ).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div>
              <label
                htmlFor="nw-item-amount"
                className="mb-1 block text-sm font-medium text-[#111827]"
              >
                Balance ({settings.currency})
              </label>
              <input
                id="nw-item-amount"
                type="number"
                step="any"
                min="0"
                required
                value={nwAmount}
                onChange={(e) => setNwAmount(e.target.value)}
                placeholder="0"
                className="ledger-input"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="nw-item-name"
              className="mb-1 block text-sm font-medium text-[#111827]"
            >
              Custom label (optional)
            </label>
            <input
              id="nw-item-name"
              type="text"
              value={nwName}
              onChange={(e) => setNwName(e.target.value)}
              placeholder={`Defaults to "${nwCategory || "account name"}"`}
              className="ledger-input"
            />
          </div>

          <div>
            <label
              htmlFor="nw-item-note"
              className="mb-1 block text-sm font-medium text-[#111827]"
            >
              Note (optional)
            </label>
            <input
              id="nw-item-note"
              type="text"
              value={nwNote}
              onChange={(e) => setNwNote(e.target.value)}
              placeholder="Optional note"
              className="ledger-input"
            />
          </div>

          {nwError && (
            <div className="flex items-start gap-2 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#991B1B]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{nwError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={savingNetWorth}
              onClick={() => setNwModalOpen(false)}
              className="ledger-btn-secondary"
            >
              Cancel
            </button>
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
                "Save balance"
              )}
            </button>
          </div>
        </form>
      </Modal>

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
