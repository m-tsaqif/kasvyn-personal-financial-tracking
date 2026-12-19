"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { detectRecurringAndSubscriptions } from "@/lib/recurring-engine";
import type { UpdateCheckResult } from "@/lib/version";
import {
  MAX_FILE_BYTES,
  WIPE_CONFIRMATION_VALUE,
  type DetectedRecurringCandidate,
  type KasvynStatePayload,
  type PeriodKey,
  type PreferencesUpdatePayload,
  type TransactionInput,
  type TransactionRecord,
} from "@/lib/types";

export interface ToastNotice {
  id: string;
  tone: "success" | "error" | "info";
  message: string;
}

export interface DocumentUploadResponse {
  status: "complete" | "partial";
  insertedCount: number;
  duplicateCount: number;
  skippedCount: number;
  reviewCount: number;
  errors: string[];
}

export interface DriveSyncResponse {
  status: "complete" | "partial";
  lastSyncedAt: string;
  transactionsImported: number;
  duplicatesSkipped: number;
  filesStored: number;
  filesNeedingReview: number;
  errors: string[];
  checkedFilesCount?: number;
}

interface KasvynContextValue {
  state: KasvynStatePayload | null;
  loading: boolean;
  loadError: string | null;
  periodSaving: boolean;
  toast: ToastNotice | null;
  dismissToast: () => void;
  notify: (tone: ToastNotice["tone"], message: string) => void;
  reloadState: () => Promise<void>;
  setSelectedPeriod: (period: PeriodKey) => Promise<void>;
  updatePreferences: (payload: PreferencesUpdatePayload) => Promise<void>;
  createTransactions: (
    inputs: TransactionInput | TransactionInput[]
  ) => Promise<{
    inserted: TransactionRecord[];
    insertedCount: number;
    duplicateCount: number;
    skippedCount: number;
    needsReviewCount: number;
    errors: string[];
  }>;
  patchTransaction: (
    id: string,
    updates: { category?: string; tags?: string[] }
  ) => Promise<TransactionRecord>;
  deleteTransaction: (id: string) => Promise<void>;
  uploadDocuments: (
    files: File[],
    options?: { autoExtract?: boolean }
  ) => Promise<DocumentUploadResponse>;
  deleteDocument: (id: string) => Promise<void>;
  runDriveSync: () => Promise<DriveSyncResponse>;
  wipeAllData: () => Promise<{ driveResetAt: string; deletedObjectsCount: number }>;
  signOut: () => Promise<void>;
  detected: {
    subscriptions: DetectedRecurringCandidate[];
    recurring: DetectedRecurringCandidate[];
    all: DetectedRecurringCandidate[];
  };
  openAddEntry: () => void;
  openImport: (initialTab?: "csv" | "documents") => void;
  openDriveSync: () => void;
  addEntryOpen: boolean;
  setAddEntryOpen: (v: boolean) => void;
  importModalState: { open: boolean; tab: "csv" | "documents" };
  setImportModalState: (v: { open: boolean; tab: "csv" | "documents" }) => void;
  driveSyncOpen: boolean;
  setDriveSyncOpen: (v: boolean) => void;
  updateInfo: UpdateCheckResult | null;
  checkingUpdates: boolean;
  updatePopupOpen: boolean;
  setUpdatePopupOpen: (v: boolean) => void;
  checkForUpdates: (force?: boolean) => Promise<UpdateCheckResult | null>;
  skipUpdateVersion: (version: string) => Promise<void>;
}

const KasvynContext = createContext<KasvynContextValue | null>(null);

export function KasvynProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<KasvynStatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [periodSaving, setPeriodSaving] = useState(false);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const [addEntryOpen, setAddEntryOpen] = useState(false);
  const [importModalState, setImportModalState] = useState<{
    open: boolean;
    tab: "csv" | "documents";
  }>({ open: false, tab: "csv" });
  const [driveSyncOpen, setDriveSyncOpen] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updatePopupOpen, setUpdatePopupOpen] = useState(false);
  const initialUpdateCheckDoneRef = useRef(false);

  const notify = useCallback((tone: ToastNotice["tone"], message: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToast({ id, tone, message });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const reloadState = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await fetch("/api/state", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to load Kasvyn data.");
      }
      setState(data as KasvynStatePayload);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load state from server."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    reloadState();
  }, [reloadState]);

  const updatePreferences = useCallback(
    async (payload: PreferencesUpdatePayload) => {
      const res = await fetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        router.replace("/login");
        throw new Error("Session expired. Please sign in again.");
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save preferences.");
      }
      setState((prev) =>
        prev
          ? {
              ...prev,
              settings: data.settings ?? prev.settings,
              tags: data.tags ?? prev.tags,
              rules: data.rules ?? prev.rules,
              transactions: data.transactions ?? prev.transactions,
            }
          : prev
      );
    },
    [router]
  );

  const setSelectedPeriod = useCallback(
    async (nextPeriod: PeriodKey) => {
      if (!state) return;
      const previousPeriod = state.settings.selectedPeriod;
      if (previousPeriod === nextPeriod) return;

      // Immediate recalculation while saving, with strict rollback on failure
      setPeriodSaving(true);
      setState((prev) =>
        prev
          ? {
              ...prev,
              settings: { ...prev.settings, selectedPeriod: nextPeriod },
            }
          : prev
      );

      try {
        await updatePreferences({ selectedPeriod: nextPeriod });
      } catch (err) {
        setState((prev) =>
          prev
            ? {
                ...prev,
                settings: { ...prev.settings, selectedPeriod: previousPeriod },
              }
            : prev
        );
        notify(
          "error",
          err instanceof Error
            ? `Could not save period: ${err.message}`
            : "Could not save selected period. Restored previous selection."
        );
      } finally {
        setPeriodSaving(false);
      }
    },
    [state, updatePreferences, notify]
  );

  const createTransactions = useCallback(
    async (inputs: TransactionInput | TransactionInput[]) => {
      const body = Array.isArray(inputs) ? { transactions: inputs } : inputs;
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.status === 401) {
        router.replace("/login");
        throw new Error("Session expired.");
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save transaction.");
      }
      await reloadState();
      return data;
    },
    [router, reloadState]
  );

  const patchTransaction = useCallback(
    async (
      id: string,
      updates: { category?: string; tags?: string[] }
    ): Promise<TransactionRecord> => {
      const res = await fetch("/api/transactions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...updates }),
      });
      if (res.status === 401) {
        router.replace("/login");
        throw new Error("Session expired.");
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update transaction.");
      }
      const saved = data.transaction as TransactionRecord;
      setState((prev) => {
        if (!prev) return prev;
        const nextTransactions = prev.transactions.map((tx) =>
          tx.id === saved.id ? saved : tx
        );
        const existingLower = new Set(prev.tags.map((t) => t.name.toLowerCase()));
        const addedTags = saved.tags
          .filter((t) => !existingLower.has(t.toLowerCase()))
          .map((name) => ({ name, createdAt: new Date().toISOString() }));
        return {
          ...prev,
          transactions: nextTransactions,
          tags:
            addedTags.length > 0
              ? [...prev.tags, ...addedTags].sort((a, b) =>
                  a.name.localeCompare(b.name)
                )
              : prev.tags,
        };
      });
      return saved;
    },
    [router]
  );

  const deleteTransaction = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/transactions?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.status === 401) {
        router.replace("/login");
        throw new Error("Session expired.");
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete transaction.");
      }
      setState((prev) =>
        prev
          ? {
              ...prev,
              transactions: prev.transactions.filter((tx) => tx.id !== id),
            }
          : prev
      );
    },
    [router]
  );

  const uploadDocuments = useCallback(
    async (
      files: File[],
      options?: { autoExtract?: boolean }
    ): Promise<DocumentUploadResponse> => {
      const autoExtract = options?.autoExtract !== false;
      const prepared: Array<{
        objectKey: string;
        filename: string;
        mimeType: string;
        size: number;
        autoExtract: boolean;
      }> = [];
      const uploadErrors: string[] = [];

      for (const file of files) {
        if (file.size > MAX_FILE_BYTES) {
          uploadErrors.push(
            `${file.name}: exceeds the 20 MB maximum file size limit.`
          );
          continue;
        }
        try {
          const urlRes = await fetch("/api/documents/upload-url", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              filename: file.name,
              mimeType: file.type || "application/octet-stream",
              size: file.size,
            }),
          });
          const urlData = await urlRes.json();
          if (!urlRes.ok) {
            throw new Error(urlData.error || "Could not create upload URL.");
          }

          const putRes = await fetch(urlData.uploadUrl as string, {
            method: "PUT",
            headers: {
              "Content-Type": file.type || "application/octet-stream",
            },
            body: file,
          });
          if (!putRes.ok) {
            throw new Error(`Storage upload failed (HTTP ${putRes.status}).`);
          }

          prepared.push({
            objectKey: urlData.objectKey as string,
            filename: file.name,
            mimeType: file.type || "application/octet-stream",
            size: file.size,
            autoExtract,
          });
        } catch (err) {
          uploadErrors.push(
            `${file.name}: ${
              err instanceof Error ? err.message : "Upload failed."
            }`
          );
        }
      }

      if (prepared.length === 0) {
        throw new Error(
          uploadErrors[0] || "No files could be uploaded. Please try again."
        );
      }

      const finRes = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files: prepared }),
      });
      const finData = await finRes.json();
      if (!finRes.ok) {
        throw new Error(finData.error || "Failed to finalize uploaded files.");
      }

      await reloadState();
      const combinedErrors = [
        ...uploadErrors,
        ...(Array.isArray(finData.errors) ? finData.errors : []),
      ];

      return {
        status: combinedErrors.length > 0 ? "partial" : "complete",
        insertedCount: Number(finData.insertedCount ?? 0),
        duplicateCount: Number(finData.duplicateCount ?? 0),
        skippedCount: Number(finData.skippedCount ?? 0),
        reviewCount: Number(finData.reviewCount ?? 0),
        errors: combinedErrors,
      };
    },
    [reloadState]
  );

  const deleteDocument = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/documents/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete document.");
      }
      setState((prev) =>
        prev
          ? { ...prev, documents: prev.documents.filter((d) => d.id !== id) }
          : prev
      );
    },
    []
  );

  const runDriveSync = useCallback(async (): Promise<DriveSyncResponse> => {
    const res = await fetch("/api/drive-sync/cron", { method: "POST" });
    if (res.status === 401) {
      router.replace("/login");
      throw new Error("Session expired.");
    }
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Drive sync failed.");
    }
    await reloadState();
    return data as DriveSyncResponse;
  }, [router, reloadState]);

  const wipeAllData = useCallback(async () => {
    const res = await fetch("/api/state", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: WIPE_CONFIRMATION_VALUE }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Failed to erase Kasvyn data.");
    }
    setState((prev) =>
      prev
        ? {
            ...prev,
            transactions: [],
            tags: [],
            rules: [],
            documents: [],
            settings: data.settings,
          }
        : prev
    );
    return {
      driveResetAt: String(data.driveResetAt),
      deletedObjectsCount: Number(data.deletedObjectsCount ?? 0),
    };
  }, []);

  const signOut = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }, [router]);

  const checkForUpdates = useCallback(
    async (force = false): Promise<UpdateCheckResult | null> => {
      setCheckingUpdates(true);
      try {
        const res = await fetch(
          force ? "/api/updates?force=1" : "/api/updates",
          { cache: "no-store" }
        );
        if (!res.ok) return null;
        const data = (await res.json()) as UpdateCheckResult;
        setUpdateInfo(data);
        return data;
      } catch {
        return null;
      } finally {
        setCheckingUpdates(false);
      }
    },
    []
  );

  const skipUpdateVersion = useCallback(
    async (version: string) => {
      await updatePreferences({ dismissedUpdateVersion: version });
      setUpdatePopupOpen(false);
      notify("info", `Skipped update notice for v${version}.`);
    },
    [updatePreferences, notify]
  );

  // Run one non-blocking upstream release check per session after state loads
  useEffect(() => {
    if (!state || initialUpdateCheckDoneRef.current) return;
    initialUpdateCheckDoneRef.current = true;

    checkForUpdates(false).then((info) => {
      if (
        info?.updateAvailable &&
        info.latestVersion &&
        info.latestVersion !== state.settings.dismissedUpdateVersion
      ) {
        setUpdatePopupOpen(true);
      }
    });
  }, [state, checkForUpdates]);

  const detected = useMemo(() => {
    if (!state) {
      return { subscriptions: [], recurring: [], all: [] };
    }
    return detectRecurringAndSubscriptions({
      transactions: state.transactions,
      dismissedPatterns: state.settings.dismissedPatterns,
      confirmedRecurring: state.settings.recurring,
      confirmedSubscriptions: state.settings.subscriptions,
    });
  }, [state]);

  const value: KasvynContextValue = {
    state,
    loading,
    loadError,
    periodSaving,
    toast,
    dismissToast,
    notify,
    reloadState,
    setSelectedPeriod,
    updatePreferences,
    createTransactions,
    patchTransaction,
    deleteTransaction,
    uploadDocuments,
    deleteDocument,
    runDriveSync,
    wipeAllData,
    signOut,
    detected,
    openAddEntry: () => setAddEntryOpen(true),
    openImport: (tab = "csv") => setImportModalState({ open: true, tab }),
    openDriveSync: () => setDriveSyncOpen(true),
    addEntryOpen,
    setAddEntryOpen,
    importModalState,
    setImportModalState,
    driveSyncOpen,
    setDriveSyncOpen,
    updateInfo,
    checkingUpdates,
    updatePopupOpen,
    setUpdatePopupOpen,
    checkForUpdates,
    skipUpdateVersion,
  };

  return (
    <KasvynContext.Provider value={value}>{children}</KasvynContext.Provider>
  );
}

export function useKasvyn() {
  const ctx = useContext(KasvynContext);
  if (!ctx) {
    throw new Error("useKasvyn must be used within KasvynProvider.");
  }
  return ctx;
}
