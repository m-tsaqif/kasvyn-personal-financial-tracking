import crypto from "crypto";
import { NextResponse } from "next/server";
import { isOwnerOrBearerAuthorized } from "@/lib/auth";
import {
  getFullState,
  insertDocumentMetadata,
  upsertSettingsKeys,
} from "@/lib/db";
import { buildDriveObjectKey, storeObjectBytes } from "@/lib/storage";
import { processAndInsertTransactions } from "@/lib/transactions-engine";
import { handleApiError } from "@/lib/api-helpers";
import {
  MAX_FILE_BYTES,
  MAX_PROCESSED_DRIVE_IDS,
  type DocumentStatus,
  type DriveSyncMeta,
  type TransactionInput,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const authorized = await isOwnerOrBearerAuthorized(request);
    if (!authorized) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const state = await getFullState();
    const { driveFolder, driveSync, processedFileIds, driveResetAt, timezone } =
      state.settings;

    return NextResponse.json({
      folder: driveFolder,
      schedule: {
        time: "08:00",
        timezone,
        cadence: "daily",
      },
      lastSyncedAt: driveSync.lastSyncedAt,
      status: driveSync.status,
      counts: {
        imported: driveSync.importedCount,
        duplicates: driveSync.duplicateCount,
        storedFiles: driveSync.storedFileCount,
        review: driveSync.reviewCount,
        errors: driveSync.errors.length,
      },
      errors: driveSync.errors,
      processedFileIds: processedFileIds.slice(-MAX_PROCESSED_DRIVE_IDS),
      resetAt: driveResetAt,
    });
  } catch (err) {
    return handleApiError(err, "Failed to read Google Drive sync state.");
  }
}

interface IncomingDriveFile {
  driveFileId: string;
  filename: string;
  mimeType?: string;
  modifiedTime?: string;
  base64Content?: string;
  status?: DocumentStatus;
}

export async function POST(request: Request) {
  try {
    const authorized = await isOwnerOrBearerAuthorized(request);
    if (!authorized) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = (await request.json()) as {
      transactions?: TransactionInput[];
      files?: IncomingDriveFile[];
      errors?: string[];
    };

    const state = await getFullState();
    const nowIso = new Date().toISOString();
    const resetAtMs = state.settings.driveResetAt
      ? Date.parse(state.settings.driveResetAt)
      : null;

    let transactionsImported = 0;
    let duplicatesSkipped = 0;
    let filesStored = 0;
    let filesNeedingReview = 0;
    const errors: string[] = Array.isArray(body.errors)
      ? body.errors.filter((e): e is string => typeof e === "string").slice(0, 20)
      : [];

    const incomingTxs = Array.isArray(body.transactions) ? body.transactions : [];
    if (incomingTxs.length > 0) {
      const normalizedTxs: TransactionInput[] = incomingTxs.map((t) => ({
        ...t,
        source: "google-drive",
        account:
          typeof t.account === "string" && t.account.trim()
            ? t.account.trim()
            : "Drive import",
        tags: [...(Array.isArray(t.tags) ? t.tags : []), "Drive import"],
      }));

      const txRes = await processAndInsertTransactions(
        normalizedTxs,
        Array.from(
          new Set([
            ...state.settings.categories,
            ...state.settings.incomeCategories,
          ])
        )
      );
      transactionsImported += txRes.insertedCount;
      duplicatesSkipped += txRes.duplicateCount;
      if (txRes.errors.length > 0) {
        errors.push(...txRes.errors.slice(0, 5));
      }
    }

    const processedSet = new Set(state.settings.processedFileIds);
    const newlyProcessed: string[] = [];
    const incomingFiles = Array.isArray(body.files) ? body.files : [];

    for (const f of incomingFiles) {
      const fileId = typeof f.driveFileId === "string" ? f.driveFileId.trim() : "";
      const filename = typeof f.filename === "string" ? f.filename.trim() : "";
      if (!fileId || !filename) {
        errors.push("Skipped file entry missing driveFileId or filename.");
        continue;
      }

      if (resetAtMs && f.modifiedTime) {
        const modMs = Date.parse(f.modifiedTime);
        if (!Number.isNaN(modMs) && modMs <= resetAtMs) {
          continue;
        }
      }

      try {
        const mimeType = f.mimeType?.trim() || "application/octet-stream";
        const status: DocumentStatus =
          f.status === "stored" || f.status === "review" || f.status === "queued"
            ? f.status
            : "stored";

        let size = 0;
        const objectKey = buildDriveObjectKey(fileId, filename);

        if (typeof f.base64Content === "string" && f.base64Content.length > 0) {
          const bytes = Buffer.from(f.base64Content, "base64");
          if (bytes.byteLength > MAX_FILE_BYTES) {
            errors.push(`${filename}: exceeds 20 MB limit after decoding.`);
            continue;
          }
          size = bytes.byteLength;
          await storeObjectBytes({ objectKey, bytes, mimeType });
        }

        await insertDocumentMetadata({
          id: crypto.randomUUID(),
          filename,
          mimeType,
          size,
          objectKey,
          status,
          source: "google-drive",
          createdAt: nowIso,
        });

        filesStored++;
        if (status === "review") filesNeedingReview++;

        if (!processedSet.has(fileId)) {
          processedSet.add(fileId);
          newlyProcessed.push(fileId);
        }
      } catch (fileErr) {
        errors.push(
          `${filename}: ${
            fileErr instanceof Error ? fileErr.message : "Failed to store Drive file."
          }`
        );
      }
    }

    const overallStatus: "complete" | "partial" =
      errors.length === 0 ? "complete" : "partial";
    const mergedProcessed = [
      ...state.settings.processedFileIds,
      ...newlyProcessed,
    ].slice(-MAX_PROCESSED_DRIVE_IDS);

    const syncMeta: DriveSyncMeta = {
      lastSyncedAt: nowIso,
      status: overallStatus,
      importedCount: transactionsImported,
      duplicateCount: duplicatesSkipped,
      storedFileCount: filesStored,
      reviewCount: filesNeedingReview,
      errors: errors.slice(0, 20),
    };

    await upsertSettingsKeys({
      processedFileIds: mergedProcessed,
      driveSync: syncMeta,
    });

    return NextResponse.json({
      status: overallStatus,
      lastSyncedAt: nowIso,
      transactionsImported,
      duplicatesSkipped,
      filesStored,
      filesNeedingReview,
      errors: errors.slice(0, 20),
    });
  } catch (err) {
    return handleApiError(err, "Google Drive sync payload failed.");
  }
}
