"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderOpen,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { Modal } from "./Modal";
import { useKasvyn } from "../KasvynProvider";
import { formatDateTimeInTimezone } from "@/lib/format";

export function DriveSyncModal() {
  const { state, driveSyncOpen, setDriveSyncOpen, runDriveSync, notify } =
    useKasvyn();
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const driveFolder = state?.settings.driveFolder;
  const driveSync = state?.settings.driveSync;
  const timezone = state?.settings.timezone ?? "Asia/Jakarta";

  async function handleRunSync() {
    setSyncing(true);
    setError(null);
    try {
      const res = await runDriveSync();
      if (res.errors.length > 0 && res.filesStored === 0) {
        setError(res.errors[0]);
      } else {
        notify(
          "success",
          res.filesStored === 0 && res.transactionsImported === 0
            ? "Inbox checked — everything is up to date."
            : `Synced ${res.filesStored} file(s), imported ${res.transactionsImported} transaction(s), skipped ${res.duplicatesSkipped} duplicate(s).`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Drive sync failed.");
    } finally {
      setSyncing(false);
    }
  }

  return (
    <Modal
      open={driveSyncOpen}
      onClose={() => !syncing && setDriveSyncOpen(false)}
      title="Google Drive inbox sync"
      description="Server-side bridge for your dedicated Kasvyn Financial Inbox folder."
    >
      <div className="space-y-4">
        <div className="rounded-[14px] border border-[#E6E8F0] bg-[#F9FAFD] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#F0EEFC] text-[#6558D3]">
                <FolderOpen className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#111827]">
                  {driveFolder?.folderName || "Kasvyn Financial Inbox"}
                </p>
                <p className="text-xs text-[#4B5563]">
                  {driveFolder?.configured
                    ? "Service account connected (read-only)"
                    : "Pending Google Drive Service Account env setup"}
                </p>
              </div>
            </div>

            {driveFolder?.folderUrl && (
              <a
                href={driveFolder.folderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ledger-btn-secondary px-3 text-xs"
              >
                Open folder
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-2 text-xs text-[#4B5563]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 font-medium text-[#111827] border border-[#E6E8F0]">
              <Clock className="h-3.5 w-3.5 text-[#6558D3]" />
              Daily at 08:00 ({timezone})
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 font-medium text-[#4B5563] border border-[#E6E8F0]">
              Last sync:{" "}
              {formatDateTimeInTimezone(driveSync?.lastSyncedAt, timezone)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-[12px] border border-[#E6E8F0] bg-white p-3">
            <p className="text-xs text-[#6B7280]">Imported</p>
            <p className="mt-1 text-lg font-bold text-[#15803D]">
              {driveSync?.importedCount ?? 0}
            </p>
          </div>
          <div className="rounded-[12px] border border-[#E6E8F0] bg-white p-3">
            <p className="text-xs text-[#6B7280]">Files stored</p>
            <p className="mt-1 text-lg font-bold text-[#111827]">
              {driveSync?.storedFileCount ?? 0}
            </p>
          </div>
          <div className="rounded-[12px] border border-[#E6E8F0] bg-white p-3">
            <p className="text-xs text-[#6B7280]">Duplicates</p>
            <p className="mt-1 text-lg font-bold text-[#1D4ED8]">
              {driveSync?.duplicateCount ?? 0}
            </p>
          </div>
          <div className="rounded-[12px] border border-[#E6E8F0] bg-white p-3">
            <p className="text-xs text-[#6B7280]">Needs review</p>
            <p className="mt-1 text-lg font-bold text-[#C2410C]">
              {driveSync?.reviewCount ?? 0}
            </p>
          </div>
        </div>

        {driveSync?.status === "complete" && driveSync.errors.length === 0 && (
          <div className="flex items-center gap-2 rounded-[12px] border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-sm text-[#166534]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Last sync completed cleanly with no errors.</span>
          </div>
        )}

        {(error || (driveSync && driveSync.errors.length > 0)) && (
          <div
            role="alert"
            className="rounded-[12px] border border-[#FED7AA] bg-[#FFF7ED] p-3.5 text-sm text-[#9A3412]"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1 text-xs">
                {error && <p className="font-medium">{error}</p>}
                {driveSync?.errors.map((e, i) => (
                  <p key={i}>{e}</p>
                ))}
              </div>
            </div>
          </div>
        )}

        <p className="text-xs leading-relaxed text-[#6B7280]">
          Drop a receipt, CSV statement, invoice, PDF, or spreadsheet into{" "}
          <strong>{driveFolder?.folderName || "Kasvyn Financial Inbox"}</strong>.
          Kasvyn checks it automatically every day at 08:00 {timezone} via its protected server endpoint without ever modifying or deleting your Drive files.
        </p>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={syncing}
            onClick={() => setDriveSyncOpen(false)}
            className="ledger-btn-secondary"
          >
            Close
          </button>
          <button
            type="button"
            disabled={syncing}
            onClick={handleRunSync}
            className="ledger-btn-primary"
          >
            {syncing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Syncing inbox...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" />
                Sync now
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
}
