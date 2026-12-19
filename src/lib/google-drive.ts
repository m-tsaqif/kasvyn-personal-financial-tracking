import crypto from "crypto";
import {
  getFullState,
  insertDocumentMetadata,
  upsertSettingsKeys,
} from "./db";
import {
  buildDriveObjectKey,
  isSupportedDocument,
  storeObjectBytes,
} from "./storage";
import { extractTransactionsFromDocument } from "./document-extractor";
import { processAndInsertTransactions } from "./transactions-engine";
import {
  MAX_FILE_BYTES,
  MAX_PROCESSED_DRIVE_IDS,
  type DriveSyncMeta,
} from "./types";

export interface DriveSyncRunResult {
  status: "complete" | "partial";
  lastSyncedAt: string;
  transactionsImported: number;
  duplicatesSkipped: number;
  filesStored: number;
  filesNeedingReview: number;
  errors: string[];
  checkedFilesCount: number;
}

interface DriveFileEntry {
  id?: string;
  name?: string;
  mimeType?: string;
  size?: string;
  modifiedTime?: string;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

async function getGoogleServiceAccountAccessToken(
  clientEmail: string,
  privateKeyPem: string
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: "https://www.googleapis.com/auth/drive.readonly",
      aud: "https://oauth2.googleapis.com/token",
      exp: nowSec + 3600,
      iat: nowSec,
    })
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned);
  const signature = base64UrlEncode(signer.sign(privateKeyPem));
  const assertion = `${unsigned}.${signature}`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  if (!tokenRes.ok) {
    throw new Error(`Google OAuth token request failed (HTTP ${tokenRes.status}).`);
  }
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    throw new Error("Google OAuth response did not include an access token.");
  }
  return tokenJson.access_token;
}

export async function runGoogleDriveInboxSync(): Promise<DriveSyncRunResult> {
  const nowIso = new Date().toISOString();
  const state = await getFullState();

  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim();
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID?.trim();

  if (!email || !rawKey || !folderId) {
    const message =
      "Google Drive sync is not yet configured. Add GOOGLE_DRIVE_FOLDER_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL, and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY in environment variables.";
    const meta: DriveSyncMeta = {
      ...state.settings.driveSync,
      lastSyncedAt: nowIso,
      status: "partial",
      errors: [message],
    };
    await upsertSettingsKeys({ driveSync: meta });
    return {
      status: "partial",
      lastSyncedAt: nowIso,
      transactionsImported: 0,
      duplicatesSkipped: 0,
      filesStored: 0,
      filesNeedingReview: 0,
      errors: [message],
      checkedFilesCount: 0,
    };
  }

  const processedSet = new Set(state.settings.processedFileIds);
  const resetAtMs = state.settings.driveResetAt
    ? Date.parse(state.settings.driveResetAt)
    : null;

  let transactionsImported = 0;
  let duplicatesSkipped = 0;
  let filesStored = 0;
  let filesNeedingReview = 0;
  const errors: string[] = [];
  const newlyProcessedIds: string[] = [];
  let checkedFilesCount = 0;

  try {
    const privateKey = rawKey.replace(/\\n/g, "\n");
    const accessToken = await getGoogleServiceAccountAccessToken(email, privateKey);

    // List ONLY direct children of the dedicated Drive folder (read-only)
    const query = `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'`;
    const listUrl = new URL("https://www.googleapis.com/drive/v3/files");
    listUrl.searchParams.set("q", query);
    listUrl.searchParams.set(
      "fields",
      "files(id,name,mimeType,size,modifiedTime)"
    );
    listUrl.searchParams.set("pageSize", "100");
    listUrl.searchParams.set("orderBy", "modifiedTime asc");
    listUrl.searchParams.set("supportsAllDrives", "true");
    listUrl.searchParams.set("includeItemsFromAllDrives", "true");

    const listRes = await fetch(listUrl.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!listRes.ok) {
      throw new Error(
        `Failed to list Google Drive folder (HTTP ${listRes.status}). Verify the folder is shared with your Service Account.`
      );
    }

    const listJson = (await listRes.json()) as { files?: DriveFileEntry[] };
    const files = Array.isArray(listJson.files) ? listJson.files : [];
    checkedFilesCount = files.length;

    for (const file of files) {
      const fileId = file.id?.trim();
      const filename = file.name?.trim() || "drive-document";
      const mimeType = file.mimeType?.trim() || "application/octet-stream";
      const modifiedTime = file.modifiedTime ?? null;

      if (!fileId) continue;
      if (processedSet.has(fileId)) continue;

      // Respect driveResetAt: never reimport files modified at or before resetAt
      if (resetAtMs && modifiedTime) {
        const modMs = Date.parse(modifiedTime);
        if (!Number.isNaN(modMs) && modMs <= resetAtMs) {
          continue;
        }
      }

      try {
        let bytes: Buffer;
        let effectiveFilename = filename;
        let effectiveMime = mimeType;

        if (mimeType === "application/vnd.google-apps.spreadsheet") {
          const expUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            fileId
          )}/export?mimeType=text%2Fcsv`;
          const expRes = await fetch(expUrl, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!expRes.ok) throw new Error(`Export failed (HTTP ${expRes.status})`);
          bytes = Buffer.from(await expRes.arrayBuffer());
          effectiveFilename = filename.endsWith(".csv")
            ? filename
            : `${filename}.csv`;
          effectiveMime = "text/csv";
        } else if (mimeType.startsWith("application/vnd.google-apps.")) {
          const expUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            fileId
          )}/export?mimeType=application%2Fpdf`;
          const expRes = await fetch(expUrl, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!expRes.ok) throw new Error(`Export failed (HTTP ${expRes.status})`);
          bytes = Buffer.from(await expRes.arrayBuffer());
          effectiveFilename = filename.endsWith(".pdf")
            ? filename
            : `${filename}.pdf`;
          effectiveMime = "application/pdf";
        } else {
          if (!isSupportedDocument(effectiveFilename, effectiveMime)) {
            errors.push(`${filename}: unsupported file format.`);
            continue;
          }
          const declaredSize = Number(file.size ?? 0);
          if (declaredSize > MAX_FILE_BYTES) {
            errors.push(`${filename}: exceeds 20 MB maximum size limit.`);
            continue;
          }
          const dlUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            fileId
          )}?alt=media&supportsAllDrives=true`;
          const dlRes = await fetch(dlUrl, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!dlRes.ok) throw new Error(`Download failed (HTTP ${dlRes.status})`);
          bytes = Buffer.from(await dlRes.arrayBuffer());
        }

        if (bytes.byteLength > MAX_FILE_BYTES) {
          errors.push(`${filename}: exceeds 20 MB after download.`);
          continue;
        }

        const objectKey = buildDriveObjectKey(fileId, effectiveFilename);
        await storeObjectBytes({
          objectKey,
          bytes,
          mimeType: effectiveMime,
        });

        const extraction = await extractTransactionsFromDocument({
          filename: effectiveFilename,
          mimeType: effectiveMime,
          bytes,
          knownCategories: Array.from(
            new Set([
              ...state.settings.categories,
              ...state.settings.incomeCategories,
            ])
          ),
          source: "google-drive",
          defaultAccount: "Drive import",
          extraTags: ["Drive import"],
        });

        if (extraction.transactions.length > 0) {
          const batchRes = await processAndInsertTransactions(
            extraction.transactions.map((t) => ({
              ...t,
              source: "google-drive",
              account: t.account?.trim() || "Drive import",
              tags: [...(t.tags ?? []), "Drive import"],
            })),
            Array.from(
              new Set([
                ...state.settings.categories,
                ...state.settings.incomeCategories,
              ])
            )
          );
          transactionsImported += batchRes.insertedCount;
          duplicatesSkipped += batchRes.duplicateCount;
        }

        const finalStatus = extraction.status;
        if (finalStatus === "review") {
          filesNeedingReview++;
        }

        await insertDocumentMetadata({
          id: crypto.randomUUID(),
          filename: effectiveFilename,
          mimeType: effectiveMime,
          size: bytes.byteLength,
          objectKey,
          status: finalStatus,
          source: "google-drive",
          createdAt: new Date().toISOString(),
        });

        filesStored++;
        newlyProcessedIds.push(fileId);
        processedSet.add(fileId);
      } catch (fileErr) {
        errors.push(
          `${filename}: ${
            fileErr instanceof Error ? fileErr.message : "processing failed"
          }`
        );
      }
    }
  } catch (err) {
    errors.push(
      err instanceof Error
        ? `Google Drive access error: ${err.message}`
        : "Google Drive access error."
    );
  }

  const mergedProcessed = [
    ...state.settings.processedFileIds,
    ...newlyProcessedIds,
  ].slice(-MAX_PROCESSED_DRIVE_IDS);

  const status: "complete" | "partial" = errors.length === 0 ? "complete" : "partial";
  const syncMeta: DriveSyncMeta = {
    lastSyncedAt: nowIso,
    status,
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

  return {
    status,
    lastSyncedAt: nowIso,
    transactionsImported,
    duplicatesSkipped,
    filesStored,
    filesNeedingReview,
    errors: errors.slice(0, 20),
    checkedFilesCount,
  };
}
