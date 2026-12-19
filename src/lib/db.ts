import fs from "fs";
import path from "path";
import crypto from "crypto";
import { Pool } from "pg";
import {
  MAX_DOCUMENTS_RETURNED,
  MAX_PROCESSED_DRIVE_IDS,
  MAX_TRANSACTIONS_RETURNED,
  STARTER_ACCOUNTS,
  STARTER_INCOME_CATEGORIES,
  STARTER_SPENDING_CATEGORIES,
  StorageUnavailableError,
  buildDefaultNetWorthCategoryAllocations,
  isValidCurrencyCode,
  isValidPeriodKey,
  type CurrencyCode,
  type DocumentInternalRecord,
  type DocumentRecord,
  type DocumentStatus,
  type DriveFolderMeta,
  type DriveSyncMeta,
  type KasvynSettings,
  type KasvynStatePayload,
  type NetWorthCategoryAllocation,
  type PeriodKey,
  type RuleRecord,
  type TagRecord,
  type TransactionNetWorthAllocation,
  type TransactionRecord,
} from "./types";

const LOCAL_DEV_DIR = path.join(process.cwd(), ".kasvyn-local-dev");
const LOCAL_DEV_DB_FILE = path.join(LOCAL_DEV_DIR, "db.json");

export function isLocalDevStorageEnabled(): boolean {
  if (process.env.VERCEL === "1" || process.env.NODE_ENV === "production") {
    return false;
  }
  if (process.env.DATABASE_URL?.trim()) {
    return false;
  }
  return process.env.KASVYN_DEV_STORAGE === "local";
}

export function getDefaultDriveFolderMeta(): DriveFolderMeta {
  const folderName =
    process.env.GOOGLE_DRIVE_FOLDER_NAME?.trim() || "Kasvyn Financial Inbox";
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID?.trim() || null;
  const serviceEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() || null;
  const serviceKey =
    process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim() || null;
  const folderUrl = folderId
    ? `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`
    : null;
  return {
    folderName,
    folderId,
    folderUrl,
    configured: Boolean(folderId && serviceEmail && serviceKey),
  };
}

export function buildEmptySettings(overrides?: {
  currency?: CurrencyCode;
  timezone?: string;
  driveResetAt?: string | null;
}): KasvynSettings {
  const envCurrency = process.env.APP_DEFAULT_CURRENCY?.trim();
  const defaultCurrency: CurrencyCode =
    overrides?.currency ??
    (isValidCurrencyCode(envCurrency) ? envCurrency : "IDR");
  const defaultTimezone =
    overrides?.timezone ??
    (process.env.APP_TIMEZONE?.trim() || "Asia/Jakarta");

  return {
    categories: [...STARTER_SPENDING_CATEGORIES],
    incomeCategories: [...STARTER_INCOME_CATEGORIES],
    accounts: [...STARTER_ACCOUNTS],
    goals: [],
    budgets: [],
    subscriptions: [],
    recurring: [],
    dismissedPatterns: [],
    assetsTotal: 0,
    liabilitiesTotal: 0,
    netWorthConfigured: false,
    netWorthItems: [],
    netWorthCategoryAllocations: buildDefaultNetWorthCategoryAllocations(),
    selectedPeriod: "all-time",
    currency: defaultCurrency,
    timezone: defaultTimezone,
    driveFolder: getDefaultDriveFolderMeta(),
    driveSync: {
      lastSyncedAt: null,
      status: "never",
      importedCount: 0,
      duplicateCount: 0,
      storedFileCount: 0,
      reviewCount: 0,
      errors: [],
    },
    processedFileIds: [],
    driveResetAt: overrides?.driveResetAt ?? null,
    dismissedUpdateVersion: null,
    freshStart: true,
  };
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    merchant TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Needs review',
    amount DOUBLE PRECISION NOT NULL CHECK (amount > 0),
    type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
    account TEXT NOT NULL DEFAULT 'Imported account',
    tags JSONB NOT NULL DEFAULT '[]'::jsonb,
    receipt BOOLEAN NOT NULL DEFAULT FALSE,
    source TEXT NOT NULL,
    fingerprint TEXT NOT NULL UNIQUE,
    net_worth_allocations JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS net_worth_allocations JSONB NOT NULL DEFAULT '[]'::jsonb`,
  `CREATE INDEX IF NOT EXISTS idx_transactions_date_created ON transactions (date DESC, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS tags (
    name TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS rules (
    id TEXT PRIMARY KEY,
    when_text TEXT NOT NULL,
    then_text TEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size BIGINT NOT NULL CHECK (size >= 0 AND size <= 20971520),
    object_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL CHECK (status IN ('queued', 'stored', 'review')),
    source TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_documents_created ON documents (created_at DESC)`,
];

declare global {
  var __kasvynPgPool: Pool | undefined;
  var __kasvynPgInitialized: boolean | undefined;
}

function getPgPool(): Pool {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new StorageUnavailableError(
      "Database is not configured. Set DATABASE_URL in environment variables."
    );
  }
  if (!global.__kasvynPgPool) {
    const isLocalHost =
      connectionString.includes("localhost") ||
      connectionString.includes("127.0.0.1");
    global.__kasvynPgPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 10000,
      ssl: isLocalHost ? undefined : { rejectUnauthorized: false },
    });
  }
  return global.__kasvynPgPool;
}

function parseStoredNetWorthAllocations(
  raw: unknown
): TransactionNetWorthAllocation[] {
  if (!Array.isArray(raw)) return [];
  const out: TransactionNetWorthAllocation[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const cat =
      typeof (item as TransactionNetWorthAllocation).category === "string"
        ? (item as TransactionNetWorthAllocation).category.trim()
        : "";
    const amt = Number((item as TransactionNetWorthAllocation).amount);
    if (!cat || !Number.isFinite(amt) || amt <= 0) continue;
    out.push({ category: cat, amount: Math.round(amt * 100) / 100 });
  }
  return out;
}

function decodeSettingsMap(rawMap: Record<string, unknown>): KasvynSettings {
  const defaults = buildEmptySettings();
  const strArr = (val: unknown, fallback: string[]) =>
    Array.isArray(val)
      ? val.filter((x): x is string => typeof x === "string")
      : fallback;

  const selectedPeriod: PeriodKey = isValidPeriodKey(rawMap.selectedPeriod)
    ? rawMap.selectedPeriod
    : "all-time";
  const currency: CurrencyCode = isValidCurrencyCode(rawMap.currency)
    ? rawMap.currency
    : defaults.currency;
  const timezone =
    typeof rawMap.timezone === "string" && rawMap.timezone.trim()
      ? rawMap.timezone.trim()
      : defaults.timezone;

  const envDrive = getDefaultDriveFolderMeta();
  const savedDrive =
    rawMap.driveFolder && typeof rawMap.driveFolder === "object"
      ? (rawMap.driveFolder as Partial<DriveFolderMeta>)
      : {};
  const driveFolder: DriveFolderMeta = {
    folderName: envDrive.folderName || savedDrive.folderName || "Kasvyn Financial Inbox",
    folderId: envDrive.folderId ?? savedDrive.folderId ?? null,
    folderUrl: envDrive.folderUrl ?? savedDrive.folderUrl ?? null,
    configured: envDrive.configured,
  };

  const savedSync =
    rawMap.driveSync && typeof rawMap.driveSync === "object"
      ? (rawMap.driveSync as Partial<DriveSyncMeta>)
      : {};
  const driveSync: DriveSyncMeta = {
    lastSyncedAt:
      typeof savedSync.lastSyncedAt === "string" ? savedSync.lastSyncedAt : null,
    status:
      savedSync.status === "complete" ||
      savedSync.status === "partial" ||
      savedSync.status === "error" ||
      savedSync.status === "never"
        ? savedSync.status
        : "never",
    importedCount: Number(savedSync.importedCount ?? 0) || 0,
    duplicateCount: Number(savedSync.duplicateCount ?? 0) || 0,
    storedFileCount: Number(savedSync.storedFileCount ?? 0) || 0,
    reviewCount: Number(savedSync.reviewCount ?? 0) || 0,
    errors: Array.isArray(savedSync.errors)
      ? savedSync.errors.filter((e): e is string => typeof e === "string").slice(0, 25)
      : [],
  };

  return {
    categories: strArr(rawMap.categories, defaults.categories),
    incomeCategories: strArr(rawMap.incomeCategories, defaults.incomeCategories),
    accounts: strArr(rawMap.accounts, defaults.accounts),
    goals: Array.isArray(rawMap.goals) ? rawMap.goals : [],
    budgets: Array.isArray(rawMap.budgets) ? rawMap.budgets : [],
    subscriptions: Array.isArray(rawMap.subscriptions)
      ? rawMap.subscriptions
      : [],
    recurring: Array.isArray(rawMap.recurring) ? rawMap.recurring : [],
    dismissedPatterns: strArr(rawMap.dismissedPatterns, []),
    assetsTotal:
      typeof rawMap.assetsTotal === "number" && Number.isFinite(rawMap.assetsTotal)
        ? rawMap.assetsTotal
        : 0,
    liabilitiesTotal:
      typeof rawMap.liabilitiesTotal === "number" &&
      Number.isFinite(rawMap.liabilitiesTotal)
        ? rawMap.liabilitiesTotal
        : 0,
    netWorthConfigured: Boolean(rawMap.netWorthConfigured),
    netWorthItems: Array.isArray(rawMap.netWorthItems)
      ? rawMap.netWorthItems
      : [],
    netWorthCategoryAllocations: Array.isArray(rawMap.netWorthCategoryAllocations)
      ? (rawMap.netWorthCategoryAllocations as unknown[])
          .filter(
            (item): item is NetWorthCategoryAllocation =>
              Boolean(item) &&
              typeof item === "object" &&
              typeof (item as NetWorthCategoryAllocation).category === "string" &&
              (item as NetWorthCategoryAllocation).category.trim().length > 0 &&
              typeof (item as NetWorthCategoryAllocation).amount === "number" &&
              Number.isFinite((item as NetWorthCategoryAllocation).amount) &&
              (item as NetWorthCategoryAllocation).amount >= 0
          )
          .map((item) => ({
            id:
              typeof item.id === "string" && item.id.trim()
                ? item.id.trim()
                : `nw-cat-${item.category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
            category: item.category.trim(),
            amount: Math.round(item.amount * 100) / 100,
          }))
      : defaults.netWorthCategoryAllocations,
    selectedPeriod,
    currency,
    timezone,
    driveFolder,
    driveSync,
    processedFileIds: strArr(rawMap.processedFileIds, []).slice(
      -MAX_PROCESSED_DRIVE_IDS
    ),
    driveResetAt:
      typeof rawMap.driveResetAt === "string" ? rawMap.driveResetAt : null,
    dismissedUpdateVersion:
      typeof rawMap.dismissedUpdateVersion === "string" &&
      rawMap.dismissedUpdateVersion.trim()
        ? rawMap.dismissedUpdateVersion.trim()
        : null,
    freshStart:
      typeof rawMap.freshStart === "boolean" ? rawMap.freshStart : true,
  };
}

// =============================================================================
// Local Dev File Store (strictly disabled on Vercel / Production)
// =============================================================================
interface LocalDevSchema {
  transactions: TransactionRecord[];
  tags: TagRecord[];
  rules: RuleRecord[];
  settings: Record<string, unknown>;
  documents: DocumentInternalRecord[];
}

function readLocalDb(): LocalDevSchema {
  fs.mkdirSync(LOCAL_DEV_DIR, { recursive: true });
  if (!fs.existsSync(LOCAL_DEV_DB_FILE)) {
    const emptySettings = buildEmptySettings();
    const initial: LocalDevSchema = {
      transactions: [],
      tags: [],
      rules: [],
      settings: { ...emptySettings },
      documents: [],
    };
    writeLocalDb(initial);
    return initial;
  }
  const raw = fs.readFileSync(LOCAL_DEV_DB_FILE, "utf-8");
  return JSON.parse(raw) as LocalDevSchema;
}

function writeLocalDb(data: LocalDevSchema): void {
  fs.mkdirSync(LOCAL_DEV_DIR, { recursive: true });
  const tmpFile = `${LOCAL_DEV_DB_FILE}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), "utf-8");
  fs.renameSync(tmpFile, LOCAL_DEV_DB_FILE);
}

// =============================================================================
// Unified Database Operations
// =============================================================================

export async function ensureDatabaseReady(): Promise<void> {
  if (isLocalDevStorageEnabled()) {
    readLocalDb();
    return;
  }
  if (global.__kasvynPgInitialized) {
    return;
  }
  const pool = getPgPool();
  try {
    for (const stmt of SCHEMA_STATEMENTS) {
      await pool.query(stmt);
    }
    const defaults = buildEmptySettings();
    const entries = Object.entries(defaults);
    for (const [key, value] of entries) {
      await pool.query(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO NOTHING`,
        [key, JSON.stringify(value)]
      );
    }
    global.__kasvynPgInitialized = true;
  } catch (err) {
    throw new StorageUnavailableError(
      err instanceof Error
        ? `Database initialization failed: ${err.message}`
        : "Database initialization failed."
    );
  }
}

export async function getFullState(): Promise<KasvynStatePayload> {
  await ensureDatabaseReady();

  if (isLocalDevStorageEnabled()) {
    const db = readLocalDb();
    const sortedTx = [...db.transactions]
      .sort((a, b) =>
        b.date !== a.date
          ? b.date.localeCompare(a.date)
          : b.createdAt.localeCompare(a.createdAt)
      )
      .slice(0, MAX_TRANSACTIONS_RETURNED);
    const sortedDocs: DocumentRecord[] = [...db.documents]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, MAX_DOCUMENTS_RETURNED)
      .map((d) => ({
        id: d.id,
        filename: d.filename,
        mimeType: d.mimeType,
        size: d.size,
        status: d.status,
        source: d.source,
        createdAt: d.createdAt,
      }));
    return {
      transactions: sortedTx,
      tags: [...db.tags].sort((a, b) => a.name.localeCompare(b.name)),
      rules: [...db.rules].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      settings: decodeSettingsMap(db.settings),
      documents: sortedDocs,
      storageBackend: "local-dev",
    };
  }

  const pool = getPgPool();
  try {
    const [txRes, tagRes, ruleRes, settingRes, docRes] = await Promise.all([
      pool.query(
        `SELECT id, date, merchant, category, amount, type, account, tags, receipt, source, fingerprint, net_worth_allocations, created_at
         FROM transactions
         ORDER BY date DESC, created_at DESC
         LIMIT $1`,
        [MAX_TRANSACTIONS_RETURNED]
      ),
      pool.query(
        `SELECT name, created_at FROM tags ORDER BY LOWER(name) ASC`
      ),
      pool.query(
        `SELECT id, when_text, then_text, enabled, created_at FROM rules ORDER BY created_at ASC`
      ),
      pool.query(`SELECT key, value FROM settings`),
      pool.query(
        `SELECT id, filename, mime_type, size, status, source, created_at
         FROM documents
         ORDER BY created_at DESC
         LIMIT $1`,
        [MAX_DOCUMENTS_RETURNED]
      ),
    ]);

    const settingsMap: Record<string, unknown> = {};
    for (const row of settingRes.rows) {
      settingsMap[row.key as string] = row.value;
    }

    const transactions: TransactionRecord[] = txRes.rows.map((r) => ({
      id: r.id,
      date: r.date,
      merchant: r.merchant,
      category: r.category,
      amount: Number(r.amount),
      type: r.type,
      account: r.account,
      tags: Array.isArray(r.tags) ? r.tags : [],
      receipt: Boolean(r.receipt),
      source: r.source,
      fingerprint: r.fingerprint,
      netWorthAllocations: parseStoredNetWorthAllocations(
        r.net_worth_allocations
      ),
      createdAt:
        r.created_at instanceof Date
          ? r.created_at.toISOString()
          : String(r.created_at),
    }));

    const tags: TagRecord[] = tagRes.rows.map((r) => ({
      name: r.name,
      createdAt:
        r.created_at instanceof Date
          ? r.created_at.toISOString()
          : String(r.created_at),
    }));

    const rules: RuleRecord[] = ruleRes.rows.map((r) => ({
      id: r.id,
      whenText: r.when_text,
      thenText: r.then_text,
      enabled: Boolean(r.enabled),
      createdAt:
        r.created_at instanceof Date
          ? r.created_at.toISOString()
          : String(r.created_at),
    }));

    const documents: DocumentRecord[] = docRes.rows.map((r) => ({
      id: r.id,
      filename: r.filename,
      mimeType: r.mime_type,
      size: Number(r.size),
      status: r.status,
      source: r.source,
      createdAt:
        r.created_at instanceof Date
          ? r.created_at.toISOString()
          : String(r.created_at),
    }));

    return {
      transactions,
      tags,
      rules,
      settings: decodeSettingsMap(settingsMap),
      documents,
      storageBackend: "supabase",
    };
  } catch (err) {
    throw new StorageUnavailableError(
      err instanceof Error ? err.message : "Failed to load state from database."
    );
  }
}

export async function getRulesAndTagsAndExistingFingerprints(
  fingerprints: string[]
): Promise<{
  rules: RuleRecord[];
  existingFingerprints: Set<string>;
}> {
  await ensureDatabaseReady();
  const uniqueFps = Array.from(new Set(fingerprints));

  if (isLocalDevStorageEnabled()) {
    const db = readLocalDb();
    const existing = new Set<string>();
    const fpSet = new Set(uniqueFps);
    for (const tx of db.transactions) {
      if (fpSet.has(tx.fingerprint)) {
        existing.add(tx.fingerprint);
      }
    }
    return { rules: [...db.rules], existingFingerprints: existing };
  }

  const pool = getPgPool();
  const [rulesRes, fpRes] = await Promise.all([
    pool.query(
      `SELECT id, when_text, then_text, enabled, created_at FROM rules ORDER BY created_at ASC`
    ),
    uniqueFps.length > 0
      ? pool.query(
          `SELECT fingerprint FROM transactions WHERE fingerprint = ANY($1::text[])`,
          [uniqueFps]
        )
      : Promise.resolve({ rows: [] }),
  ]);

  const rules: RuleRecord[] = rulesRes.rows.map((r) => ({
    id: r.id,
    whenText: r.when_text,
    thenText: r.then_text,
    enabled: Boolean(r.enabled),
    createdAt:
      r.created_at instanceof Date
        ? r.created_at.toISOString()
        : String(r.created_at),
  }));

  const existingFingerprints = new Set<string>(
    fpRes.rows.map((r) => String(r.fingerprint))
  );
  return { rules, existingFingerprints };
}

export async function insertTransactionsRaw(
  records: TransactionRecord[]
): Promise<{ inserted: TransactionRecord[]; duplicateCount: number }> {
  await ensureDatabaseReady();
  if (records.length === 0) {
    return { inserted: [], duplicateCount: 0 };
  }

  if (isLocalDevStorageEnabled()) {
    const db = readLocalDb();
    const existingFps = new Set(db.transactions.map((t) => t.fingerprint));
    const existingTagMap = new Map(
      db.tags.map((t) => [t.name.toLowerCase(), t.name])
    );
    const inserted: TransactionRecord[] = [];
    let duplicateCount = 0;

    for (const rec of records) {
      if (existingFps.has(rec.fingerprint)) {
        duplicateCount++;
        continue;
      }
      existingFps.add(rec.fingerprint);
      db.transactions.push(rec);
      inserted.push(rec);
      for (const tag of rec.tags) {
        if (!existingTagMap.has(tag.toLowerCase())) {
          existingTagMap.set(tag.toLowerCase(), tag);
          db.tags.push({ name: tag, createdAt: rec.createdAt });
        }
      }
    }
    if (inserted.length > 0) {
      db.settings.freshStart = false;
      writeLocalDb(db);
    }
    return { inserted, duplicateCount };
  }

  const pool = getPgPool();
  const client = await pool.connect();
  const inserted: TransactionRecord[] = [];
  let duplicateCount = 0;

  try {
    await client.query("BEGIN");
    const tagsToEnsure = new Map<string, string>();

    for (const rec of records) {
      const res = await client.query(
        `INSERT INTO transactions
         (id, date, merchant, category, amount, type, account, tags, receipt, source, fingerprint, net_worth_allocations, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12::jsonb,$13)
         ON CONFLICT (fingerprint) DO NOTHING
         RETURNING id`,
        [
          rec.id,
          rec.date,
          rec.merchant,
          rec.category,
          rec.amount,
          rec.type,
          rec.account,
          JSON.stringify(rec.tags),
          rec.receipt,
          rec.source,
          rec.fingerprint,
          JSON.stringify(rec.netWorthAllocations ?? []),
          rec.createdAt,
        ]
      );
      if (res.rowCount && res.rowCount > 0) {
        inserted.push(rec);
        for (const tag of rec.tags) {
          if (!tagsToEnsure.has(tag.toLowerCase())) {
            tagsToEnsure.set(tag.toLowerCase(), tag);
          }
        }
      } else {
        duplicateCount++;
      }
    }

    for (const tagName of tagsToEnsure.values()) {
      await client.query(
        `INSERT INTO tags (name, created_at)
         SELECT $1, NOW()
         WHERE NOT EXISTS (SELECT 1 FROM tags WHERE LOWER(name) = LOWER($1))`,
        [tagName]
      );
    }

    if (inserted.length > 0) {
      await client.query(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ('freshStart', 'false'::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`
      );
    }

    await client.query("COMMIT");
    return { inserted, duplicateCount };
  } catch (err) {
    await client.query("ROLLBACK");
    throw new StorageUnavailableError(
      err instanceof Error ? err.message : "Failed to save transactions."
    );
  } finally {
    client.release();
  }
}

export async function updateTransactionById(
  id: string,
  updates: { category?: string; tags?: string[] }
): Promise<TransactionRecord | null> {
  await ensureDatabaseReady();

  if (isLocalDevStorageEnabled()) {
    const db = readLocalDb();
    const idx = db.transactions.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    const current = db.transactions[idx];
    const updated: TransactionRecord = {
      ...current,
      category: updates.category !== undefined ? updates.category : current.category,
      tags: updates.tags !== undefined ? updates.tags : current.tags,
    };
    db.transactions[idx] = updated;
    if (updates.tags) {
      const existingTagMap = new Set(db.tags.map((t) => t.name.toLowerCase()));
      for (const tag of updates.tags) {
        if (!existingTagMap.has(tag.toLowerCase())) {
          existingTagMap.add(tag.toLowerCase());
          db.tags.push({ name: tag, createdAt: new Date().toISOString() });
        }
      }
    }
    writeLocalDb(db);
    return updated;
  }

  const pool = getPgPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existingRes = await client.query(
      `SELECT id, date, merchant, category, amount, type, account, tags, receipt, source, fingerprint, net_worth_allocations, created_at
       FROM transactions WHERE id = $1`,
      [id]
    );
    if (existingRes.rowCount === 0) {
      await client.query("ROLLBACK");
      return null;
    }
    const row = existingRes.rows[0];
    const nextCategory =
      updates.category !== undefined ? updates.category : row.category;
    const nextTags: string[] =
      updates.tags !== undefined
        ? updates.tags
        : Array.isArray(row.tags)
          ? row.tags
          : [];

    await client.query(
      `UPDATE transactions SET category = $2, tags = $3::jsonb WHERE id = $1`,
      [id, nextCategory, JSON.stringify(nextTags)]
    );

    if (updates.tags) {
      for (const tagName of updates.tags) {
        await client.query(
          `INSERT INTO tags (name, created_at)
           SELECT $1, NOW()
           WHERE NOT EXISTS (SELECT 1 FROM tags WHERE LOWER(name) = LOWER($1))`,
          [tagName]
        );
      }
    }

    await client.query("COMMIT");
    return {
      id: row.id,
      date: row.date,
      merchant: row.merchant,
      category: nextCategory,
      amount: Number(row.amount),
      type: row.type,
      account: row.account,
      tags: nextTags,
      receipt: Boolean(row.receipt),
      source: row.source,
      fingerprint: row.fingerprint,
      netWorthAllocations: parseStoredNetWorthAllocations(
        row.net_worth_allocations
      ),
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw new StorageUnavailableError(
      err instanceof Error ? err.message : "Failed to update transaction."
    );
  } finally {
    client.release();
  }
}

export async function deleteTransactionById(
  id: string
): Promise<TransactionRecord | null> {
  await ensureDatabaseReady();

  if (isLocalDevStorageEnabled()) {
    const db = readLocalDb();
    const target = db.transactions.find((t) => t.id === id) ?? null;
    if (!target) return null;
    db.transactions = db.transactions.filter((t) => t.id !== id);
    writeLocalDb(db);
    return target;
  }

  const pool = getPgPool();
  const res = await pool.query(
    `DELETE FROM transactions
     WHERE id = $1
     RETURNING id, date, merchant, category, amount, type, account, tags, receipt, source, fingerprint, net_worth_allocations, created_at`,
    [id]
  );
  if (!res.rowCount || res.rowCount === 0) return null;
  const r = res.rows[0];
  return {
    id: r.id,
    date: r.date,
    merchant: r.merchant,
    category: r.category,
    amount: Number(r.amount),
    type: r.type,
    account: r.account,
    tags: Array.isArray(r.tags) ? r.tags : [],
    receipt: Boolean(r.receipt),
    source: r.source,
    fingerprint: r.fingerprint,
    netWorthAllocations: parseStoredNetWorthAllocations(
      r.net_worth_allocations
    ),
    createdAt:
      r.created_at instanceof Date
        ? r.created_at.toISOString()
        : String(r.created_at),
  };
}

export async function upsertSettingsKeys(
  partial: Record<string, unknown>
): Promise<void> {
  await ensureDatabaseReady();
  const entries = Object.entries(partial).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return;

  if (isLocalDevStorageEnabled()) {
    const db = readLocalDb();
    for (const [key, value] of entries) {
      db.settings[key] = value;
    }
    writeLocalDb(db);
    return;
  }

  const pool = getPgPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const [key, value] of entries) {
      await client.query(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [key, JSON.stringify(value)]
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw new StorageUnavailableError(
      err instanceof Error ? err.message : "Failed to save settings."
    );
  } finally {
    client.release();
  }
}

export async function replaceTags(
  tagNames: string[],
  stripTagFromTransactions?: string
): Promise<TagRecord[]> {
  await ensureDatabaseReady();
  const now = new Date().toISOString();

  if (isLocalDevStorageEnabled()) {
    const db = readLocalDb();
    const existingByLower = new Map(
      db.tags.map((t) => [t.name.toLowerCase(), t])
    );
    const nextTags: TagRecord[] = [];
    const seen = new Set<string>();
    for (const raw of tagNames) {
      const cleaned = raw.trim();
      if (!cleaned) continue;
      const lower = cleaned.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      const prev = existingByLower.get(lower);
      nextTags.push(prev ?? { name: cleaned, createdAt: now });
    }
    db.tags = nextTags;
    if (stripTagFromTransactions) {
      const target = stripTagFromTransactions.trim().toLowerCase();
      db.transactions = db.transactions.map((tx) => ({
        ...tx,
        tags: tx.tags.filter((t) => t.toLowerCase() !== target),
      }));
    }
    writeLocalDb(db);
    return nextTags;
  }

  const pool = getPgPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existingRes = await client.query(`SELECT name, created_at FROM tags`);
    const existingByLower = new Map<string, TagRecord>(
      existingRes.rows.map((r) => [
        String(r.name).toLowerCase(),
        {
          name: r.name,
          createdAt:
            r.created_at instanceof Date
              ? r.created_at.toISOString()
              : String(r.created_at),
        },
      ])
    );

    const nextTags: TagRecord[] = [];
    const seen = new Set<string>();
    for (const raw of tagNames) {
      const cleaned = raw.trim();
      if (!cleaned) continue;
      const lower = cleaned.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      nextTags.push(existingByLower.get(lower) ?? { name: cleaned, createdAt: now });
    }

    await client.query(`DELETE FROM tags`);
    for (const tag of nextTags) {
      await client.query(
        `INSERT INTO tags (name, created_at) VALUES ($1, $2)`,
        [tag.name, tag.createdAt]
      );
    }

    if (stripTagFromTransactions) {
      const target = stripTagFromTransactions.trim().toLowerCase();
      const txRes = await client.query(
        `SELECT id, tags FROM transactions WHERE jsonb_array_length(tags) > 0`
      );
      for (const row of txRes.rows) {
        const currentTags: string[] = Array.isArray(row.tags) ? row.tags : [];
        const filtered = currentTags.filter((t) => t.toLowerCase() !== target);
        if (filtered.length !== currentTags.length) {
          await client.query(
            `UPDATE transactions SET tags = $2::jsonb WHERE id = $1`,
            [row.id, JSON.stringify(filtered)]
          );
        }
      }
    }

    await client.query("COMMIT");
    return nextTags;
  } catch (err) {
    await client.query("ROLLBACK");
    throw new StorageUnavailableError(
      err instanceof Error ? err.message : "Failed to save tags."
    );
  } finally {
    client.release();
  }
}

export async function replaceRules(rules: RuleRecord[]): Promise<RuleRecord[]> {
  await ensureDatabaseReady();

  if (isLocalDevStorageEnabled()) {
    const db = readLocalDb();
    db.rules = rules;
    writeLocalDb(db);
    return rules;
  }

  const pool = getPgPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM rules`);
    for (const r of rules) {
      await client.query(
        `INSERT INTO rules (id, when_text, then_text, enabled, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [r.id, r.whenText, r.thenText, r.enabled, r.createdAt]
      );
    }
    await client.query("COMMIT");
    return rules;
  } catch (err) {
    await client.query("ROLLBACK");
    throw new StorageUnavailableError(
      err instanceof Error ? err.message : "Failed to save rules."
    );
  } finally {
    client.release();
  }
}

export async function insertDocumentMetadata(
  doc: DocumentInternalRecord
): Promise<DocumentRecord> {
  await ensureDatabaseReady();

  if (isLocalDevStorageEnabled()) {
    const db = readLocalDb();
    db.documents.push(doc);
    db.settings.freshStart = false;
    writeLocalDb(db);
    return {
      id: doc.id,
      filename: doc.filename,
      mimeType: doc.mimeType,
      size: doc.size,
      status: doc.status,
      source: doc.source,
      createdAt: doc.createdAt,
    };
  }

  const pool = getPgPool();
  await pool.query(
    `INSERT INTO documents (id, filename, mime_type, size, object_key, status, source, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      doc.id,
      doc.filename,
      doc.mimeType,
      doc.size,
      doc.objectKey,
      doc.status,
      doc.source,
      doc.createdAt,
    ]
  );
  await pool.query(
    `INSERT INTO settings (key, value, updated_at)
     VALUES ('freshStart', 'false'::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`
  );
  return {
    id: doc.id,
    filename: doc.filename,
    mimeType: doc.mimeType,
    size: doc.size,
    status: doc.status,
    source: doc.source,
    createdAt: doc.createdAt,
  };
}

export async function updateDocumentStatus(
  id: string,
  status: DocumentStatus
): Promise<void> {
  await ensureDatabaseReady();

  if (isLocalDevStorageEnabled()) {
    const db = readLocalDb();
    const doc = db.documents.find((d) => d.id === id);
    if (doc) {
      doc.status = status;
      writeLocalDb(db);
    }
    return;
  }

  const pool = getPgPool();
  await pool.query(`UPDATE documents SET status = $2 WHERE id = $1`, [
    id,
    status,
  ]);
}

export async function getDocumentInternalById(
  id: string
): Promise<DocumentInternalRecord | null> {
  await ensureDatabaseReady();

  if (isLocalDevStorageEnabled()) {
    const db = readLocalDb();
    return db.documents.find((d) => d.id === id) ?? null;
  }

  const pool = getPgPool();
  const res = await pool.query(
    `SELECT id, filename, mime_type, size, object_key, status, source, created_at
     FROM documents WHERE id = $1`,
    [id]
  );
  if (res.rowCount === 0) return null;
  const r = res.rows[0];
  return {
    id: r.id,
    filename: r.filename,
    mimeType: r.mime_type,
    size: Number(r.size),
    objectKey: r.object_key,
    status: r.status,
    source: r.source,
    createdAt:
      r.created_at instanceof Date
        ? r.created_at.toISOString()
        : String(r.created_at),
  };
}

export async function deleteDocumentById(
  id: string
): Promise<DocumentInternalRecord | null> {
  await ensureDatabaseReady();
  const doc = await getDocumentInternalById(id);
  if (!doc) return null;

  if (isLocalDevStorageEnabled()) {
    const db = readLocalDb();
    db.documents = db.documents.filter((d) => d.id !== id);
    writeLocalDb(db);
    return doc;
  }

  const pool = getPgPool();
  await pool.query(`DELETE FROM documents WHERE id = $1`, [id]);
  return doc;
}

export async function listAllDocumentObjectKeys(): Promise<string[]> {
  await ensureDatabaseReady();

  if (isLocalDevStorageEnabled()) {
    const db = readLocalDb();
    return db.documents.map((d) => d.objectKey);
  }

  const pool = getPgPool();
  const res = await pool.query(`SELECT object_key FROM documents`);
  return res.rows.map((r) => String(r.object_key));
}

export interface StoredPasswordResetToken {
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
}

export async function getRawSettingValue<T = unknown>(
  key: string
): Promise<T | null> {
  await ensureDatabaseReady();

  if (isLocalDevStorageEnabled()) {
    const db = readLocalDb();
    return key in db.settings ? (db.settings[key] as T) : null;
  }

  const pool = getPgPool();
  const res = await pool.query(`SELECT value FROM settings WHERE key = $1`, [
    key,
  ]);
  if (res.rowCount === 0) return null;
  return res.rows[0].value as T;
}

export async function wipeDatabaseState(): Promise<{
  driveResetAt: string;
  settings: KasvynSettings;
}> {
  await ensureDatabaseReady();
  const currentState = await getFullState();
  const savedPasswordOverride = await getRawSettingValue<string>(
    "ownerPasswordHashOverride"
  );
  const driveResetAt = new Date().toISOString();
  const freshSettings = buildEmptySettings({
    currency: currentState.settings.currency,
    timezone: currentState.settings.timezone,
    driveResetAt,
  });

  if (isLocalDevStorageEnabled()) {
    const settingsPayload: Record<string, unknown> = { ...freshSettings };
    if (savedPasswordOverride) {
      settingsPayload.ownerPasswordHashOverride = savedPasswordOverride;
    }
    const clean: LocalDevSchema = {
      transactions: [],
      tags: [],
      rules: [],
      settings: settingsPayload,
      documents: [],
    };
    writeLocalDb(clean);
    return { driveResetAt, settings: freshSettings };
  }

  const pool = getPgPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM transactions`);
    await client.query(`DELETE FROM documents`);
    await client.query(`DELETE FROM rules`);
    await client.query(`DELETE FROM tags`);
    await client.query(`DELETE FROM settings`);

    for (const [key, value] of Object.entries(freshSettings)) {
      await client.query(
        `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2::jsonb, NOW())`,
        [key, JSON.stringify(value)]
      );
    }
    if (savedPasswordOverride) {
      await client.query(
        `INSERT INTO settings (key, value, updated_at) VALUES ('ownerPasswordHashOverride', $1::jsonb, NOW())`,
        [JSON.stringify(savedPasswordOverride)]
      );
    }
    await client.query("COMMIT");
    return { driveResetAt, settings: freshSettings };
  } catch (err) {
    await client.query("ROLLBACK");
    throw new StorageUnavailableError(
      err instanceof Error ? err.message : "Failed to wipe database."
    );
  } finally {
    client.release();
  }
}
