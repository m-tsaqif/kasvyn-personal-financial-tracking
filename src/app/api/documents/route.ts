import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import {
  getFullState,
  insertDocumentMetadata,
  updateDocumentStatus,
} from "@/lib/db";
import {
  buildUploadObjectKey,
  isSupportedDocument,
  readObjectBytes,
  storeObjectBytes,
} from "@/lib/storage";
import { extractTransactionsFromDocument } from "@/lib/document-extractor";
import { processAndInsertTransactions } from "@/lib/transactions-engine";
import { handleApiError } from "@/lib/api-helpers";
import {
  MAX_FILE_BYTES,
  type DocumentRecord,
  type DocumentStatus,
} from "@/lib/types";

export const dynamic = "force-dynamic";

interface ProcessedFileSummary {
  document: DocumentRecord;
  insertedCount: number;
  duplicateCount: number;
  skippedCount: number;
  note?: string;
}

async function processSingleStoredFile(params: {
  objectKey: string;
  filename: string;
  mimeType: string;
  size: number;
  bytes: Buffer;
  autoExtract: boolean;
  knownCategories: string[];
}): Promise<ProcessedFileSummary> {
  const docId = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  // Record metadata initially as queued
  const createdDoc = await insertDocumentMetadata({
    id: docId,
    filename: params.filename,
    mimeType: params.mimeType,
    size: params.size,
    objectKey: params.objectKey,
    status: "queued",
    source: "upload",
    createdAt,
  });

  if (!params.autoExtract) {
    await updateDocumentStatus(docId, "stored");
    return {
      document: { ...createdDoc, status: "stored" },
      insertedCount: 0,
      duplicateCount: 0,
      skippedCount: 0,
    };
  }

  const extraction = await extractTransactionsFromDocument({
    filename: params.filename,
    mimeType: params.mimeType,
    bytes: params.bytes,
    knownCategories: params.knownCategories,
    source: "document",
  });

  let insertedCount = 0;
  let duplicateCount = 0;
  let skippedCount = extraction.skippedCount;

  if (extraction.transactions.length > 0) {
    const txRes = await processAndInsertTransactions(
      extraction.transactions,
      params.knownCategories
    );
    insertedCount = txRes.insertedCount;
    duplicateCount = txRes.duplicateCount;
    skippedCount += txRes.skippedCount;
  }

  const finalStatus: DocumentStatus = extraction.status;
  await updateDocumentStatus(docId, finalStatus);

  return {
    document: { ...createdDoc, status: finalStatus },
    insertedCount,
    duplicateCount,
    skippedCount,
    note: extraction.note,
  };
}

export async function POST(request: Request) {
  try {
    await requireOwnerSession();
    const contentType = request.headers.get("content-type") || "";
    const state = await getFullState();
    const results: ProcessedFileSummary[] = [];
    const errors: string[] = [];

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const autoExtract = formData.get("autoExtract") !== "false";
      const fileEntries: File[] = [];

      for (const [key, value] of formData.entries()) {
        if ((key === "files" || key === "file") && value instanceof File) {
          fileEntries.push(value);
        }
      }

      if (fileEntries.length === 0) {
        return NextResponse.json(
          { error: "Please select at least one file to upload." },
          { status: 400 }
        );
      }

      for (const file of fileEntries) {
        if (file.size > MAX_FILE_BYTES) {
          errors.push(
            `${file.name}: exceeds the 20 MB maximum file size limit.`
          );
          continue;
        }
        if (!isSupportedDocument(file.name, file.type)) {
          errors.push(`${file.name}: unsupported file type.`);
          continue;
        }

        try {
          const bytes = Buffer.from(await file.arrayBuffer());
          const objectKey = buildUploadObjectKey(file.name);
          await storeObjectBytes({
            objectKey,
            bytes,
            mimeType: file.type || "application/octet-stream",
          });
          const summary = await processSingleStoredFile({
            objectKey,
            filename: file.name,
            mimeType: file.type || "application/octet-stream",
            size: bytes.byteLength,
            bytes,
            autoExtract,
            knownCategories: Array.from(
              new Set([
                ...state.settings.categories,
                ...state.settings.incomeCategories,
              ])
            ),
          });
          results.push(summary);
        } catch (fileErr) {
          errors.push(
            `${file.name}: ${
              fileErr instanceof Error ? fileErr.message : "Upload failed."
            }`
          );
        }
      }
    } else {
      // Finalize direct signed uploads (supports full 20 MB on Vercel)
      const body = (await request.json()) as {
        files?: Array<{
          objectKey: string;
          filename: string;
          mimeType?: string;
          size: number;
          autoExtract?: boolean;
        }>;
      };

      const files = Array.isArray(body.files) ? body.files : [];
      if (files.length === 0) {
        return NextResponse.json(
          { error: "No uploaded files provided for finalization." },
          { status: 400 }
        );
      }

      for (const item of files) {
        if (
          !item.objectKey ||
          !item.objectKey.startsWith("uploads/") ||
          !item.filename
        ) {
          errors.push("Invalid uploaded file reference.");
          continue;
        }
        if (!Number.isFinite(item.size) || item.size <= 0 || item.size > MAX_FILE_BYTES) {
          errors.push(
            `${item.filename}: exceeds the 20 MB maximum file size limit.`
          );
          continue;
        }

        try {
          const bytes = await readObjectBytes(item.objectKey);
          if (bytes.byteLength > MAX_FILE_BYTES) {
            errors.push(`${item.filename}: exceeds the 20 MB maximum size.`);
            continue;
          }
          const summary = await processSingleStoredFile({
            objectKey: item.objectKey,
            filename: item.filename,
            mimeType: item.mimeType || "application/octet-stream",
            size: bytes.byteLength,
            bytes,
            autoExtract: item.autoExtract !== false,
            knownCategories: Array.from(
              new Set([
                ...state.settings.categories,
                ...state.settings.incomeCategories,
              ])
            ),
          });
          results.push(summary);
        } catch (fileErr) {
          errors.push(
            `${item.filename}: ${
              fileErr instanceof Error ? fileErr.message : "Processing failed."
            }`
          );
        }
      }
    }

    if (results.length === 0 && errors.length > 0) {
      return NextResponse.json(
        { error: errors[0], errors },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        status: errors.length > 0 ? "partial" : "complete",
        documents: results.map((r) => r.document),
        results,
        insertedCount: results.reduce((s, r) => s + r.insertedCount, 0),
        duplicateCount: results.reduce((s, r) => s + r.duplicateCount, 0),
        skippedCount: results.reduce((s, r) => s + r.skippedCount, 0),
        reviewCount: results.filter((r) => r.document.status === "review").length,
        errors,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err, "Document upload failed.");
  }
}
