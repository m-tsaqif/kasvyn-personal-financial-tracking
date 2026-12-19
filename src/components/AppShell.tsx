"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronRight,
  Cloud,
  CreditCard,
  FileText,
  Info,
  LayoutDashboard,
  LogOut,
  PieChart,
  Plus,
  RefreshCw,
  Repeat,
  Settings,
  Sliders,
  Sparkles,
  Target,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { useRef, type ReactNode } from "react";
import { useKasvyn } from "./KasvynProvider";
import { AddEntryModal } from "./modals/AddEntryModal";
import { ImportModal } from "./modals/ImportModal";
import { DriveSyncModal } from "./modals/DriveSyncModal";
import { UpdateAvailableModal } from "./modals/UpdateAvailableModal";

export const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { href: "/recurring", label: "Recurring", icon: Repeat },
  { href: "/subscriptions", label: "Subscriptions", icon: CreditCard },
  { href: "/budgets", label: "Budgets", icon: PieChart },
  { href: "/goals", label: "Goals", icon: Target },
  { href: "/documents", label: "Documents", icon: FileText },
  { href: "/rules", label: "Rules", icon: Sliders },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const mobileNavRef = useRef<HTMLDivElement>(null);
  const {
    state,
    loading,
    loadError,
    reloadState,
    toast,
    dismissToast,
    openAddEntry,
    openImport,
    openDriveSync,
    signOut,
    updateInfo,
    setUpdatePopupOpen,
  } = useKasvyn();

  const hasVisibleUpdate = Boolean(
    updateInfo?.updateAvailable &&
      updateInfo.latestVersion &&
      updateInfo.latestVersion !== state?.settings.dismissedUpdateVersion
  );

  const currentNav =
    NAV_ITEMS.find((item) =>
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
    ) ?? NAV_ITEMS[0];

  function scrollMobileNavRight() {
    mobileNavRef.current?.scrollBy({ left: 180, behavior: "smooth" });
  }

  return (
    <div className="min-h-screen bg-[#F6F7FB] text-[#111827]">
      {/* Desktop Sidebar (238px wide) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[238px] flex-col border-r border-[#E6E8F0] bg-white lg:flex">
        <div className="flex h-[76px] items-center gap-3 border-b border-[#E6E8F0] px-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#6558D3] text-white shadow-sm">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-[#111827]">
              Kasvyn
            </div>
            <div className="text-xs text-[#6B7280]">Personal Finance</div>
          </div>
        </div>

        <nav
          aria-label="Primary navigation"
          className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[44px] items-center gap-3 rounded-[12px] px-3.5 text-sm font-medium transition ${
                  active
                    ? "bg-[#F0EEFC] font-semibold text-[#6558D3]"
                    : "text-[#4B5563] hover:bg-[#F6F7FB] hover:text-[#111827]"
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    active ? "text-[#6558D3]" : "text-[#6B7280]"
                  }`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#E6E8F0] p-3">
          {hasVisibleUpdate && updateInfo?.latestVersion && (
            <button
              type="button"
              onClick={() => setUpdatePopupOpen(true)}
              className="mb-2 flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[10px] border border-[#DDD6FE] bg-[#F0EEFC] px-3 py-2 text-xs font-semibold text-[#6558D3] transition hover:bg-[#E4E0FA]"
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                Update v{updateInfo.latestVersion}
              </span>
              <span>View</span>
            </button>
          )}
          {state?.storageBackend === "local-dev" && (
            <div className="mb-2 rounded-[10px] bg-[#FFF7ED] px-3 py-2 text-xs text-[#9A3412]">
              Local dev store active
            </div>
          )}
          <button
            type="button"
            onClick={signOut}
            className="flex min-h-[44px] w-full items-center gap-2.5 rounded-[12px] px-3.5 text-sm font-medium text-[#4B5563] transition hover:bg-[#F6F7FB] hover:text-[#111827]"
          >
            <LogOut className="h-4 w-4 text-[#6B7280]" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-h-screen flex-col lg:pl-[238px]">
        {/* Sticky Top Bar (76px on desktop, compact on mobile) */}
        <header
          style={{ paddingTop: "var(--safe-top)" }}
          className="sticky top-0 z-20 border-b border-[#E6E8F0] bg-white/95 backdrop-blur"
        >
          <div className="mx-auto flex h-[64px] max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:h-[76px]">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#6558D3] text-white lg:hidden">
                <Wallet className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-bold tracking-tight text-[#111827] sm:text-xl">
                  {currentNav.label}
                </h1>
              </div>
            </div>

            {/* Global actions: Drive sync, Import, Add entry */}
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={openDriveSync}
                aria-label="Drive sync"
                className="ledger-btn-secondary px-2.5 sm:px-3.5"
              >
                <Cloud className="h-4 w-4 text-[#6558D3]" />
                <span className="hidden sm:inline">Drive sync</span>
              </button>

              <button
                type="button"
                onClick={() => openImport("csv")}
                aria-label="Import"
                className="ledger-btn-secondary px-2.5 sm:px-3.5"
              >
                <Upload className="h-4 w-4 text-[#4B5563]" />
                <span className="hidden sm:inline">Import</span>
              </button>

              <button
                type="button"
                onClick={openAddEntry}
                aria-label="Add entry"
                className="ledger-btn-primary px-3 sm:px-4"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden xs:inline sm:inline">Add entry</span>
              </button>
            </div>
          </div>
        </header>

        {/* Inline Toast Notification */}
        {toast && (
          <div className="mx-auto w-full max-w-[1440px] px-4 pt-3 sm:px-6">
            <div
              role="status"
              className={`flex items-center justify-between gap-3 rounded-[12px] border px-4 py-3 text-sm ${
                toast.tone === "success"
                  ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]"
                  : toast.tone === "error"
                    ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                    : "border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]"
              }`}
            >
              <div className="flex items-center gap-2.5">
                {toast.tone === "success" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : toast.tone === "error" ? (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                ) : (
                  <Info className="h-4 w-4 shrink-0" />
                )}
                <span>{toast.message}</span>
              </div>
              <button
                type="button"
                onClick={dismissToast}
                aria-label="Dismiss notification"
                className="rounded-lg p-1 hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Page Body */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 pb-28 sm:px-6 lg:py-7 lg:pb-10">
          {loading ? (
            <div className="space-y-5" aria-busy="true" aria-label="Loading Kasvyn state">
              <div className="h-11 w-56 animate-pulse rounded-[12px] bg-[#E6E8F0]" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-36 animate-pulse rounded-[16px] border border-[#E6E8F0] bg-white"
                  />
                ))}
              </div>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="h-72 animate-pulse rounded-[16px] border border-[#E6E8F0] bg-white" />
                <div className="h-72 animate-pulse rounded-[16px] border border-[#E6E8F0] bg-white" />
              </div>
            </div>
          ) : loadError || !state ? (
            <div className="ledger-card mx-auto mt-10 max-w-lg p-6 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#FEF2F2] text-[#DC2626]">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-semibold text-[#111827]">
                Unable to load Kasvyn data
              </h2>
              <p className="mt-2 text-sm text-[#4B5563]">
                {loadError || "The storage backend is currently unreachable."}
              </p>
              <button
                type="button"
                onClick={reloadState}
                className="ledger-btn-primary mt-5"
              >
                <RefreshCw className="h-4 w-4" />
                Retry connection
              </button>
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      {/* Mobile Horizontally Scrollable Bottom Navigation (all 9 tabs reachable with visual cue) */}
      <nav
        aria-label="Mobile navigation"
        style={{ paddingBottom: "var(--safe-bottom)" }}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E6E8F0] bg-white/95 backdrop-blur lg:hidden"
      >
        <div className="relative flex items-center">
          <div
            ref={mobileNavRef}
            className="no-scrollbar flex flex-1 items-center gap-1 overflow-x-auto px-2 py-1.5 pr-11"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-[52px] min-w-[76px] shrink-0 flex-col items-center justify-center gap-1 rounded-[12px] px-2.5 text-xs font-medium transition ${
                    active
                      ? "bg-[#F0EEFC] font-semibold text-[#6558D3]"
                      : "text-[#4B5563] hover:bg-[#F6F7FB]"
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </Link>
              );
            })}
          </div>
          {/* Clear visual scroll affordance button */}
          <button
            type="button"
            onClick={scrollMobileNavRight}
            aria-label="Scroll navigation tabs"
            className="absolute right-0 top-0 bottom-0 flex w-10 items-center justify-center bg-gradient-to-l from-white via-white/95 to-transparent text-[#6558D3]"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </nav>

      {/* Global Modals */}
      <AddEntryModal />
      <ImportModal />
      <DriveSyncModal />
      <UpdateAvailableModal />
    </div>
  );
}
