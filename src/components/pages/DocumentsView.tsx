"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { useKasvyn } from "../KasvynProvider";
import { formatDateTimeInTimezone, formatFileSize } from "@/lib/format";
import { MAX_FILE_BYTES, type DocumentRecord } from "@/lib/types";

export function DocumentsView() {
  const { state, uploadDocuments, deleteDocument, runDriveSync, notify } =
    useKasvyn();
  const settings = state!.settings;
  const documents = state!.documents;
  const driveFolder = settings.driveFolder;
  const driveSync = settings.driveSync;
  const timezone = settings.timezone;

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleUpload() {
    if (selectedFiles.length === 0) return;
    setUploadError(null);
    setUploading(true);
    try {
      const res = await uploadDocuments(selectedFiles, { autoExtract: true });
      setSelectedFiles([]);
      notify(
        res.status === "complete" ? "success" : "info",
        `Stored file(s): ${res.insertedCount} transaction(s) extracted, ${res.duplicateCount} duplicate(s), ${res.reviewCount} marked for review.`
      );
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to upload documents."
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleDriveSyncNow() {
    setSyncing(true);
    try {
      const res = await runDriveSync();
      notify(
        res.status === "complete" ? "success" : "info",
        res.errors.length > 0 && res.filesStored === 0
          ? res.errors[0]
          : `Drive sync complete: ${res.filesStored} stored, ${res.transactionsImported} imported, ${res.filesNeedingReview} review.`
      );
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Google Drive sync failed."
      );
    } finally {
      setSyncing(false);
    }
  }

  async function handleDeleteDoc(doc: DocumentRecord) {
    if (!window.confirm(`Delete "${doc.filename}" from your Kasvyn vault?`)) {
      return;
    }
    setDeletingId(doc.id);
    try {
      await deleteDocument(doc.id);
      notify("success", `Deleted "${doc.filename}".`);
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to delete document."
      );
    } finally {
      setDeletingId(null);
    }
  }

  function renderStatusBadge(status: DocumentRecord["status"]) {
    if (status === "stored") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-xs font-semibold text-[#15803D]">
          <CheckCircle2 className="h-3.5 w-3.5" />
          stored
        </span>
      );
    }
    if (status === "review") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#FFEDD5] px-2.5 py-0.5 text-xs font-semibold text-[#C2410C]">
          <AlertCircle className="h-3.5 w-3.5" />
          review
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#DBEAFE] px-2.5 py-0.5 text-xs font-semibold text-[#1D4ED8]">
        <Clock className="h-3.5 w-3.5" />
        queued
      </span>
    );
  }

  return (
    <div className="space-y-6">
      {/* Two Primary Cards */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Card 1: Upload Documents */}
        <div className="ledger-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#F0EEFC] text-[#6558D3]">
                <Upload className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-[#111827]">
                  Upload documents
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Receipts, statements, invoices, PDFs, images, CSVs, and spreadsheets (max 20 MB each)
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-[12px] border border-dashed border-[#C7CCE0] bg-[#F9FAFD] p-4">
              <input
                type="file"
                multiple
                accept="image/*,.pdf,.csv,.xlsx,.xls,.txt"
                onChange={(e) => {
                  setUploadError(null);
                  setSelectedFiles(Array.from(e.target.files ?? []));
                }}
                className="block w-full text-sm text-[#4B5563] file:mr-3 file:min-h-[40px] file:rounded-[10px] file:border-0 file:bg-[#6558D3] file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-[#5548C2]"
              />
              {selectedFiles.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-[#374151]">
                  {selectedFiles.map((f, idx) => (
                    <li key={idx} className="flex items-center justify-between gap-2">
                      <span className="truncate">{f.name}</span>
                      <span
                        className={
                          f.size > MAX_FILE_BYTES ? "text-[#DC2626] font-semibold" : "text-[#6B7280]"
                        }
                      >
                        {formatFileSize(f.size)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {uploadError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              disabled={selectedFiles.length === 0 || uploading}
              onClick={handleUpload}
              className="ledger-btn-primary"
            >
              {uploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  Upload to vault
                </>
              )}
            </button>
          </div>
        </div>

        {/* Card 2: Google Drive Inbox */}
        <div className="ledger-card flex flex-col justify-between p-5">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#DBEAFE] text-[#1D4ED8]">
                  <FolderOpen className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-[#111827]">
                    Google Drive inbox
                  </h2>
                  <p className="text-xs text-[#6B7280]">
                    {driveFolder.folderName}
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-1 text-xs font-semibold text-[#15803D]">
                <Clock className="h-3.5 w-3.5" />
                Daily 08:00 ({timezone})
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-[10px] bg-[#F9FAFD] p-2.5">
                <div className="text-xs text-[#6B7280]">Imported</div>
                <div className="mt-0.5 text-base font-bold text-[#15803D]">
                  {driveSync.importedCount}
                </div>
              </div>
              <div className="rounded-[10px] bg-[#F9FAFD] p-2.5">
                <div className="text-xs text-[#6B7280]">Stored</div>
                <div className="mt-0.5 text-base font-bold text-[#111827]">
                  {driveSync.storedFileCount}
                </div>
              </div>
              <div className="rounded-[10px] bg-[#F9FAFD] p-2.5">
                <div className="text-xs text-[#6B7280]">Duplicates</div>
                <div className="mt-0.5 text-base font-bold text-[#1D4ED8]">
                  {driveSync.duplicateCount}
                </div>
              </div>
              <div className="rounded-[10px] bg-[#F9FAFD] p-2.5">
                <div className="text-xs text-[#6B7280]">Review</div>
                <div className="mt-0.5 text-base font-bold text-[#C2410C]">
                  {driveSync.reviewCount}
                </div>
              </div>
            </div>

            <p className="mt-3 text-xs text-[#6B7280]">
              Last sync:{" "}
              <strong className="text-[#111827]">
                {formatDateTimeInTimezone(driveSync.lastSyncedAt, timezone)}
              </strong>
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            {driveFolder.folderUrl && (
              <a
                href={driveFolder.folderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ledger-btn-secondary text-xs"
              >
                Open Drive folder
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              disabled={syncing}
              onClick={handleDriveSyncNow}
              className="ledger-btn-primary text-xs"
            >
              {syncing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Syncing...
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" />
                  Run sync
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Secure Document Vault List */}
      <section className="ledger-card overflow-hidden">
        <div className="border-b border-[#E6E8F0] px-5 py-4">
          <h2 className="text-base font-semibold text-[#111827]">
            Document vault ({documents.length})
          </h2>
          <p className="text-xs text-[#6B7280]">
            Original files are stored privately in your cloud bucket and accessed only through your authenticated Kasvyn session.
          </p>
        </div>

        {documents.length === 0 ? (
          <div className="p-8 text-center">
            <FileText className="mx-auto h-8 w-8 text-[#9CA3AF]" />
            <p className="mt-2.5 text-sm font-medium text-[#4B5563]">
              No documents yet. Upload a file or add one to your Drive inbox.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E6E8F0] text-left">
              <thead className="bg-[#F9FAFD] text-xs font-semibold uppercase tracking-wide text-[#4B5563]">
                <tr>
                  <th className="px-4 py-3">Filename</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Size</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Imported</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEF5] text-sm">
                {documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-[#FAFBFD]">
                    <td className="max-w-[260px] truncate px-4 py-3 font-medium text-[#111827]">
                      {doc.filename}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#4B5563]">
                      {doc.mimeType}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-[#4B5563]">
                      {formatFileSize(doc.size)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs capitalize text-[#4B5563]">
                      {doc.source}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {renderStatusBadge(doc.status)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-[#4B5563]">
                      {formatDateTimeInTimezone(doc.createdAt, timezone)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <a
                          href={`/api/documents/${encodeURIComponent(doc.id)}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#E6E8F0] text-[#4B5563] hover:bg-[#F6F7FB] hover:text-[#6558D3]"
                          aria-label={`Download ${doc.filename}`}
                          title="Download original file"
                        >
                          <Download className="h-4 w-4" />
                        </a>
                        <button
                          type="button"
                          disabled={deletingId === doc.id}
                          onClick={() => handleDeleteDoc(doc)}
                          aria-label={`Delete ${doc.filename}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#E6E8F0] text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
