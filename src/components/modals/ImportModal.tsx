"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Upload,
} from "lucide-react";
import { Modal } from "./Modal";
import { useKasvyn } from "../KasvynProvider";
import {
  inspectCsvText,
  parseCsvWithMapping,
  type CsvColumnMapping,
  type CsvInspectionResult,
} from "@/lib/csv-parser";
import { formatFileSize } from "@/lib/format";
import { MAX_FILE_BYTES } from "@/lib/types";

export function ImportModal() {
  const {
    state,
    importModalState,
    setImportModalState,
    createTransactions,
    uploadDocuments,
    notify,
  } = useKasvyn();

  const tab = importModalState.tab;
  const open = importModalState.open;

  // CSV state
  const [csvFilename, setCsvFilename] = useState<string>("");
  const [csvRawText, setCsvRawText] = useState<string>("");
  const [inspection, setInspection] = useState<CsvInspectionResult | null>(null);
  const [mapping, setMapping] = useState<CsvColumnMapping | null>(null);
  const [defaultAccount, setDefaultAccount] = useState<string>("Imported account");
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvSummary, setCsvSummary] = useState<{
    insertedCount: number;
    duplicateCount: number;
    skippedCount: number;
    needsReviewCount: number;
    errors: string[];
  } | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);

  // Document upload state
  const [docFiles, setDocFiles] = useState<File[]>([]);
  const [docUploading, setDocUploading] = useState(false);
  const [docSummary, setDocSummary] = useState<{
    status: string;
    insertedCount: number;
    duplicateCount: number;
    reviewCount: number;
    errors: string[];
  } | null>(null);
  const [docError, setDocError] = useState<string | null>(null);

  const accounts = state?.settings.accounts ?? [];
  const categories = Array.from(
    new Set([
      ...(state?.settings.categories ?? []),
      ...(state?.settings.incomeCategories ?? []),
    ])
  );

  useEffect(() => {
    if (!open) return;
    setCsvFilename("");
    setCsvRawText("");
    setInspection(null);
    setMapping(null);
    setDefaultAccount(accounts[0] ?? "Imported account");
    setCsvSummary(null);
    setCsvError(null);
    setDocFiles([]);
    setDocSummary(null);
    setDocError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function handleCsvFilePick(file: File | null) {
    setCsvError(null);
    setCsvSummary(null);
    if (!file) {
      setInspection(null);
      setMapping(null);
      setCsvRawText("");
      setCsvFilename("");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setCsvError("CSV file exceeds the 20 MB maximum size limit.");
      return;
    }
    try {
      const text = await file.text();
      const result = inspectCsvText(text);
      setCsvFilename(file.name);
      setCsvRawText(text);
      setInspection(result);
      setMapping(result.mapping);
    } catch {
      setCsvError("Could not read CSV file. Please verify the file encoding.");
    }
  }

  async function handleRunCsvImport() {
    if (!csvRawText || !mapping) return;
    setCsvError(null);

    if (!mapping.dateColumn || !mapping.merchantColumn) {
      setCsvError("Please map both Date and Merchant / Description columns.");
      return;
    }
    if (!mapping.amountColumn && !mapping.debitColumn && !mapping.creditColumn) {
      setCsvError("Please map either an Amount column or Debit/Credit columns.");
      return;
    }

    setCsvImporting(true);
    try {
      const parsed = parseCsvWithMapping({
        csvText: csvRawText,
        mapping,
        knownCategories: categories,
        defaultAccount: defaultAccount || "Imported account",
        source: "csv",
      });

      if (parsed.transactions.length === 0) {
        setCsvSummary({
          insertedCount: 0,
          duplicateCount: 0,
          skippedCount: parsed.skippedCount,
          needsReviewCount: 0,
          errors:
            parsed.errors.length > 0
              ? parsed.errors
              : ["No valid transaction rows were found in this CSV."],
        });
        setCsvImporting(false);
        return;
      }

      const saveRes = await createTransactions(parsed.transactions);
      const summary = {
        insertedCount: saveRes.insertedCount,
        duplicateCount: saveRes.duplicateCount,
        skippedCount: parsed.skippedCount + saveRes.skippedCount,
        needsReviewCount: saveRes.needsReviewCount,
        errors: [...parsed.errors, ...saveRes.errors].slice(0, 8),
      };
      setCsvSummary(summary);
      notify(
        "success",
        `CSV import complete: ${summary.insertedCount} inserted, ${summary.duplicateCount} duplicates skipped.`
      );
    } catch (err) {
      setCsvError(
        err instanceof Error ? err.message : "CSV import failed."
      );
    } finally {
      setCsvImporting(false);
    }
  }

  async function handleDocumentUpload() {
    if (docFiles.length === 0) {
      setDocError("Select one or more documents to upload.");
      return;
    }
    setDocError(null);
    setDocSummary(null);
    setDocUploading(true);

    try {
      const res = await uploadDocuments(docFiles, { autoExtract: true });
      setDocSummary(res);
      setDocFiles([]);
      notify(
        res.status === "complete" ? "success" : "info",
        `Uploaded files safely (${res.insertedCount} transactions extracted, ${res.reviewCount} marked for review).`
      );
    } catch (err) {
      setDocError(
        err instanceof Error ? err.message : "Document upload failed."
      );
    } finally {
      setDocUploading(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() =>
        !csvImporting &&
        !docUploading &&
        setImportModalState({ ...importModalState, open: false })
      }
      title="Import financial data"
      description="Import CSV bank/card statements or upload receipts, invoices, PDFs, and spreadsheets."
      maxWidthClass="max-w-2xl"
    >
      {/* Mode switcher */}
      <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-[12px] bg-[#F3F4F8] p-1">
        <button
          type="button"
          onClick={() => setImportModalState({ open: true, tab: "csv" })}
          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] text-sm font-semibold transition ${
            tab === "csv"
              ? "bg-white text-[#6558D3] shadow-sm"
              : "text-[#4B5563] hover:text-[#111827]"
          }`}
        >
          <FileSpreadsheet className="h-4 w-4" />
          CSV statement
        </button>
        <button
          type="button"
          onClick={() => setImportModalState({ open: true, tab: "documents" })}
          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] text-sm font-semibold transition ${
            tab === "documents"
              ? "bg-white text-[#6558D3] shadow-sm"
              : "text-[#4B5563] hover:text-[#111827]"
          }`}
        >
          <FileUp className="h-4 w-4" />
          Documents &amp; receipts
        </button>
      </div>

      {tab === "csv" ? (
        <div className="space-y-4">
          <div className="rounded-[14px] border border-dashed border-[#C7CCE0] bg-[#F9FAFD] p-4">
            <label className="block text-sm font-medium text-[#111827]">
              Choose CSV statement file (max 20 MB)
            </label>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => handleCsvFilePick(e.target.files?.[0] ?? null)}
              className="mt-2.5 block w-full text-sm text-[#4B5563] file:mr-3 file:min-h-[40px] file:rounded-[10px] file:border-0 file:bg-[#6558D3] file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-[#5548C2]"
            />
            {csvFilename && inspection && (
              <p className="mt-2 text-xs text-[#4B5563]">
                Loaded <strong>{csvFilename}</strong> — {inspection.totalRows}{" "}
                data rows, {inspection.headers.length} columns detected.
              </p>
            )}
          </div>

          {inspection && mapping && (
            <>
              {inspection.needsManualMapping && (
                <div className="flex items-start gap-2.5 rounded-[12px] border border-[#FED7AA] bg-[#FFF7ED] p-3.5 text-sm text-[#9A3412]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">Column mapping confirmation needed</p>
                    <p className="mt-0.5 text-xs">
                      {inspection.ambiguousReasons.join(" ")} Verify the fields below before importing.
                    </p>
                  </div>
                </div>
              )}

              {/* Column mapping controls */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#4B5563]">
                    Date column *
                  </label>
                  <select
                    value={mapping.dateColumn ?? ""}
                    onChange={(e) =>
                      setMapping({ ...mapping, dateColumn: e.target.value || null })
                    }
                    className="ledger-input"
                  >
                    <option value="">-- Select column --</option>
                    {inspection.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#4B5563]">
                    Merchant / Description *
                  </label>
                  <select
                    value={mapping.merchantColumn ?? ""}
                    onChange={(e) =>
                      setMapping({
                        ...mapping,
                        merchantColumn: e.target.value || null,
                      })
                    }
                    className="ledger-input"
                  >
                    <option value="">-- Select column --</option>
                    {inspection.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#4B5563]">
                    Single Amount column
                  </label>
                  <select
                    value={mapping.amountColumn ?? ""}
                    onChange={(e) =>
                      setMapping({
                        ...mapping,
                        amountColumn: e.target.value || null,
                        debitColumn: e.target.value ? null : mapping.debitColumn,
                        creditColumn: e.target.value ? null : mapping.creditColumn,
                      })
                    }
                    className="ledger-input"
                  >
                    <option value="">-- None (use Debit/Credit) --</option>
                    {inspection.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#4B5563]">
                    Default account (if not in CSV)
                  </label>
                  <select
                    value={defaultAccount}
                    onChange={(e) => setDefaultAccount(e.target.value)}
                    className="ledger-input"
                  >
                    <option value="Imported account">Imported account</option>
                    {accounts.map((acc) => (
                      <option key={acc} value={acc}>
                        {acc}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#4B5563]">
                    Debit column (optional)
                  </label>
                  <select
                    value={mapping.debitColumn ?? ""}
                    onChange={(e) =>
                      setMapping({
                        ...mapping,
                        debitColumn: e.target.value || null,
                        amountColumn: e.target.value ? null : mapping.amountColumn,
                      })
                    }
                    className="ledger-input"
                  >
                    <option value="">-- None --</option>
                    {inspection.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#4B5563]">
                    Credit column (optional)
                  </label>
                  <select
                    value={mapping.creditColumn ?? ""}
                    onChange={(e) =>
                      setMapping({
                        ...mapping,
                        creditColumn: e.target.value || null,
                        amountColumn: e.target.value ? null : mapping.amountColumn,
                      })
                    }
                    className="ledger-input"
                  >
                    <option value="">-- None --</option>
                    {inspection.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#4B5563]">
                    Category column (optional)
                  </label>
                  <select
                    value={mapping.categoryColumn ?? ""}
                    onChange={(e) =>
                      setMapping({
                        ...mapping,
                        categoryColumn: e.target.value || null,
                      })
                    }
                    className="ledger-input"
                  >
                    <option value="">-- None (use Needs review) --</option>
                    {inspection.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#4B5563]">
                    Account column (optional)
                  </label>
                  <select
                    value={mapping.accountColumn ?? ""}
                    onChange={(e) =>
                      setMapping({
                        ...mapping,
                        accountColumn: e.target.value || null,
                      })
                    }
                    className="ledger-input"
                  >
                    <option value="">-- None --</option>
                    {inspection.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {mapping.amountColumn && (
                <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 text-sm text-[#374151]">
                  <input
                    type="checkbox"
                    checked={Boolean(mapping.positiveIsExpense)}
                    onChange={(e) =>
                      setMapping({
                        ...mapping,
                        positiveIsExpense: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-[#D1D5DB] text-[#6558D3]"
                  />
                  <span>
                    Positive amounts in this statement represent expenses (e.g. some credit card exports)
                  </span>
                </label>
              )}

              {/* Preview table */}
              {inspection.sampleRows.length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#6B7280]">
                    Preview (first {inspection.sampleRows.length} rows)
                  </p>
                  <div className="overflow-x-auto rounded-[12px] border border-[#E6E8F0]">
                    <table className="min-w-full divide-y divide-[#E6E8F0] text-left text-xs">
                      <thead className="bg-[#F9FAFB] text-[#4B5563]">
                        <tr>
                          {inspection.headers.slice(0, 6).map((h) => (
                            <th key={h} className="whitespace-nowrap px-3 py-2 font-semibold">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E8F0] bg-white text-[#111827]">
                        {inspection.sampleRows.slice(0, 4).map((row, idx) => (
                          <tr key={idx}>
                            {inspection.headers.slice(0, 6).map((h) => (
                              <td
                                key={h}
                                className="max-w-[180px] truncate whitespace-nowrap px-3 py-2"
                              >
                                {row[h] ?? ""}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {csvError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#991B1B]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{csvError}</span>
            </div>
          )}

          {csvSummary && (
            <div className="rounded-[12px] border border-[#BBF7D0] bg-[#F0FDF4] p-4 text-sm text-[#166534]">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4" />
                Import result
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded-lg bg-white p-2.5">
                  <div className="text-[#4B5563]">Inserted</div>
                  <div className="mt-0.5 text-base font-bold text-[#15803D]">
                    {csvSummary.insertedCount}
                  </div>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <div className="text-[#4B5563]">Duplicates</div>
                  <div className="mt-0.5 text-base font-bold text-[#1D4ED8]">
                    {csvSummary.duplicateCount}
                  </div>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <div className="text-[#4B5563]">Skipped</div>
                  <div className="mt-0.5 text-base font-bold text-[#4B5563]">
                    {csvSummary.skippedCount}
                  </div>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <div className="text-[#4B5563]">Needs review</div>
                  <div className="mt-0.5 text-base font-bold text-[#C2410C]">
                    {csvSummary.needsReviewCount}
                  </div>
                </div>
              </div>
              {csvSummary.errors.length > 0 && (
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-[#9A3412]">
                  {csvSummary.errors.map((e, idx) => (
                    <li key={idx}>{e}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={csvImporting}
              onClick={() =>
                setImportModalState({ ...importModalState, open: false })
              }
              className="ledger-btn-secondary"
            >
              Close
            </button>
            <button
              type="button"
              disabled={!inspection || csvImporting}
              onClick={handleRunCsvImport}
              className="ledger-btn-primary"
            >
              {csvImporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Importing...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  Import statement
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-[14px] border border-dashed border-[#C7CCE0] bg-[#F9FAFD] p-4">
            <label className="block text-sm font-medium text-[#111827]">
              Upload receipts, invoices, PDFs, images, or spreadsheets (max 20 MB each)
            </label>
            <input
              type="file"
              multiple
              accept="image/*,.pdf,.csv,.xlsx,.xls,.txt"
              onChange={(e) => {
                setDocError(null);
                setDocSummary(null);
                setDocFiles(Array.from(e.target.files ?? []));
              }}
              className="mt-2.5 block w-full text-sm text-[#4B5563] file:mr-3 file:min-h-[40px] file:rounded-[10px] file:border-0 file:bg-[#6558D3] file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-[#5548C2]"
            />
            <p className="mt-2 text-xs text-[#6B7280]">
              Original bytes are saved to private cloud storage first. Grounded values are extracted when clear; uncertain extractions are flagged as <strong>review</strong> without inventing data.
            </p>
          </div>

          {docFiles.length > 0 && (
            <ul className="divide-y divide-[#E6E8F0] rounded-[12px] border border-[#E6E8F0] bg-white">
              {docFiles.map((f, i) => (
                <li
                  key={`${f.name}-${i}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                >
                  <span className="truncate font-medium text-[#111827]">
                    {f.name}
                  </span>
                  <span
                    className={`shrink-0 text-xs font-medium ${
                      f.size > MAX_FILE_BYTES ? "text-[#DC2626]" : "text-[#6B7280]"
                    }`}
                  >
                    {formatFileSize(f.size)}
                    {f.size > MAX_FILE_BYTES ? " (over 20 MB)" : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {docError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#991B1B]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{docError}</span>
            </div>
          )}

          {docSummary && (
            <div className="rounded-[12px] border border-[#BBF7D0] bg-[#F0FDF4] p-4 text-sm text-[#166534]">
              <p className="font-semibold">
                Upload {docSummary.status === "partial" ? "partially completed" : "complete"}
              </p>
              <p className="mt-1 text-xs">
                Transactions inserted: <strong>{docSummary.insertedCount}</strong> · Duplicates skipped:{" "}
                <strong>{docSummary.duplicateCount}</strong> · Marked for review:{" "}
                <strong>{docSummary.reviewCount}</strong>
              </p>
              {docSummary.errors.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-xs text-[#9A3412]">
                  {docSummary.errors.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={docUploading}
              onClick={() =>
                setImportModalState({ ...importModalState, open: false })
              }
              className="ledger-btn-secondary"
            >
              Close
            </button>
            <button
              type="button"
              disabled={docFiles.length === 0 || docUploading}
              onClick={handleDocumentUpload}
              className="ledger-btn-primary"
            >
              {docUploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  Upload {docFiles.length > 0 ? `(${docFiles.length})` : ""}
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
