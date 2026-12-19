import fs from "fs";
import path from "path";
import crypto from "crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { MAX_FILE_BYTES, StorageUnavailableError } from "./types";
import { isLocalDevStorageEnabled } from "./db";
import { signLocalUploadToken } from "./auth";

const LOCAL_BLOB_DIR = path.join(process.cwd(), ".kasvyn-local-dev", "blobs");

export const SUPPORTED_DOCUMENT_EXTENSIONS = new Set([
  ".csv",
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".heic",
  ".heif",
  ".xlsx",
  ".xls",
  ".txt",
]);

export function sanitizeFilename(filename: string): string {
  const base = path.basename(filename || "document").trim();
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned.slice(0, 120) || "document";
}

export function isSupportedDocument(filename: string, mimeType: string): boolean {
  const ext = path.extname(filename).toLowerCase();
  if (SUPPORTED_DOCUMENT_EXTENSIONS.has(ext)) return true;
  const mime = (mimeType || "").toLowerCase();
  return (
    mime.startsWith("image/") ||
    mime === "application/pdf" ||
    mime === "text/csv" ||
    mime === "text/plain" ||
    mime.includes("spreadsheet") ||
    mime.includes("excel")
  );
}

export function buildUploadObjectKey(filename: string): string {
  const safe = sanitizeFilename(filename);
  return `uploads/${crypto.randomUUID()}-${safe}`;
}

export function buildDriveObjectKey(fileId: string, filename: string): string {
  const safeId = fileId.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 80);
  const safeName = sanitizeFilename(filename);
  return `drive-inbox/${safeId}-${safeName}`;
}

function getBucketName(): string {
  return process.env.SUPABASE_STORAGE_BUCKET?.trim() || "kasvyn-documents";
}

function getSupabaseAdminClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) {
    throw new StorageUnavailableError(
      "Object storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
    );
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function resolveLocalBlobPath(objectKey: string): string {
  const normalized = path.normalize(objectKey).replace(/^(\.\.(\/|\\|$))+/, "");
  const full = path.resolve(LOCAL_BLOB_DIR, normalized);
  if (!full.startsWith(path.resolve(LOCAL_BLOB_DIR))) {
    throw new Error("Invalid object key path.");
  }
  return full;
}

export async function createDirectUploadTarget(params: {
  filename: string;
  mimeType: string;
  size: number;
}): Promise<{
  objectKey: string;
  uploadUrl: string;
  method: "PUT";
  mode: "supabase-signed" | "local-signed";
}> {
  if (params.size <= 0 || params.size > MAX_FILE_BYTES) {
    throw new Error(
      `File exceeds the 20 MB maximum limit (${(params.size / (1024 * 1024)).toFixed(2)} MB).`
    );
  }
  if (!isSupportedDocument(params.filename, params.mimeType)) {
    throw new Error(
      "Unsupported file type. Upload PDF, image, CSV, or Excel spreadsheet files."
    );
  }

  const objectKey = buildUploadObjectKey(params.filename);

  if (isLocalDevStorageEnabled()) {
    const expires = Date.now() + 5 * 60 * 1000;
    const sig = signLocalUploadToken(objectKey, expires);
    const uploadUrl = `/api/documents/local-upload?key=${encodeURIComponent(
      objectKey
    )}&expires=${expires}&sig=${encodeURIComponent(sig)}`;
    return {
      objectKey,
      uploadUrl,
      method: "PUT",
      mode: "local-signed",
    };
  }

  const client = getSupabaseAdminClient();
  const bucket = getBucketName();
  const { data, error } = await client.storage
    .from(bucket)
    .createSignedUploadUrl(objectKey);

  if (error || !data?.signedUrl) {
    throw new StorageUnavailableError(
      error?.message ||
        `Unable to create signed upload URL for bucket "${bucket}". Ensure the private bucket exists in Supabase Storage.`
    );
  }

  return {
    objectKey,
    uploadUrl: data.signedUrl,
    method: "PUT",
    mode: "supabase-signed",
  };
}

export async function storeObjectBytes(params: {
  objectKey: string;
  bytes: Buffer;
  mimeType: string;
}): Promise<void> {
  if (params.bytes.byteLength > MAX_FILE_BYTES) {
    throw new Error("File exceeds the 20 MB maximum limit.");
  }

  if (isLocalDevStorageEnabled()) {
    const dest = resolveLocalBlobPath(params.objectKey);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, params.bytes);
    return;
  }

  const client = getSupabaseAdminClient();
  const bucket = getBucketName();
  const { error } = await client.storage
    .from(bucket)
    .upload(params.objectKey, params.bytes, {
      contentType: params.mimeType || "application/octet-stream",
      upsert: true,
    });

  if (error) {
    throw new StorageUnavailableError(
      `Failed to store object in private storage: ${error.message}`
    );
  }
}

export async function readObjectBytes(objectKey: string): Promise<Buffer> {
  if (isLocalDevStorageEnabled()) {
    const full = resolveLocalBlobPath(objectKey);
    if (!fs.existsSync(full)) {
      throw new Error("Stored document file was not found.");
    }
    return fs.readFileSync(full);
  }

  const client = getSupabaseAdminClient();
  const bucket = getBucketName();
  const { data, error } = await client.storage.from(bucket).download(objectKey);
  if (error || !data) {
    throw new StorageUnavailableError(
      error?.message || "Failed to download stored object."
    );
  }
  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function deleteStoredObject(objectKey: string): Promise<void> {
  if (isLocalDevStorageEnabled()) {
    const full = resolveLocalBlobPath(objectKey);
    if (fs.existsSync(full)) {
      fs.unlinkSync(full);
    }
    return;
  }

  const client = getSupabaseAdminClient();
  const bucket = getBucketName();
  const { error } = await client.storage.from(bucket).remove([objectKey]);
  if (error) {
    throw new StorageUnavailableError(
      `Failed to remove stored object: ${error.message}`
    );
  }
}

export async function purgeAllStoredObjects(
  knownKeys: string[]
): Promise<number> {
  if (isLocalDevStorageEnabled()) {
    let deleted = 0;
    if (fs.existsSync(LOCAL_BLOB_DIR)) {
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else {
            fs.unlinkSync(full);
            deleted++;
          }
        }
      };
      walk(LOCAL_BLOB_DIR);
    }
    return deleted;
  }

  const client = getSupabaseAdminClient();
  const bucket = getBucketName();
  const allKeys = new Set<string>(knownKeys);

  for (const prefix of ["uploads", "drive-inbox"]) {
    const { data, error } = await client.storage
      .from(bucket)
      .list(prefix, { limit: 1000 });
    if (!error && Array.isArray(data)) {
      for (const item of data) {
        if (item.name && !item.name.endsWith("/")) {
          allKeys.add(`${prefix}/${item.name}`);
        }
      }
    }
  }

  const keysList = Array.from(allKeys);
  if (keysList.length === 0) return 0;

  let removed = 0;
  for (let i = 0; i < keysList.length; i += 100) {
    const chunk = keysList.slice(i, i + 100);
    const { error } = await client.storage.from(bucket).remove(chunk);
    if (error) {
      throw new StorageUnavailableError(
        `Failed to wipe stored files: ${error.message}`
      );
    }
    removed += chunk.length;
  }
  return removed;
}
