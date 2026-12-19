export const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_TRANSACTIONS_RETURNED = 5000;
export const MAX_DOCUMENTS_RETURNED = 100;
export const MAX_PROCESSED_DRIVE_IDS = 5000;
export const WIPE_CONFIRMATION_VALUE = "DELETE ALL KASVYN DATA";

export const STARTER_SPENDING_CATEGORIES: string[] = [
  "Housing",
  "Groceries",
  "Shopping",
  "Dining",
  "Transportation",
  "Utilities",
  "Subscriptions",
  "Insurance",
  "Health",
  "Entertainment",
  "Needs review",
  "Other",
];

export const STARTER_INCOME_CATEGORIES: string[] = [
  "Salary",
  "Freelance",
  "Business",
  "Bonus",
  "Investment Returns",
  "Gift",
  "Other Income",
];

// Combined lookup list preserved for backwards compatibility
export const STARTER_CATEGORIES: string[] = [
  ...STARTER_SPENDING_CATEGORIES,
  "Income",
];

export const STARTER_ACCOUNTS: string[] = [
  "Main Checking",
  "Everyday Visa",
  "Rewards Card",
  "Cash",
];

export const DEFAULT_NET_WORTH_CATEGORIES: string[] = [
  "Needs",
  "Wants",
  "Savings",
];

export type NetWorthItemType = "asset" | "liability";

export interface NetWorthItem {
  id: string;
  name: string;
  type: NetWorthItemType;
  category: string; // Managed account name (legacy key)
  account?: string | null; // Managed account name (e.g. Cash, BCA)
  amount: number;
  note?: string | null;
}

export interface NetWorthCategoryAllocation {
  id: string;
  category: string;
  amount: number;
}

export function buildDefaultNetWorthCategoryAllocations(): NetWorthCategoryAllocation[] {
  return DEFAULT_NET_WORTH_CATEGORIES.map((category) => ({
    id: `nw-cat-${category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    category,
    amount: 0,
  }));
}

export const PERIOD_KEYS = [
  "all-time",
  "this-month",
  "last-month",
  "last-3-months",
  "last-6-months",
  "this-year",
] as const;

export type PeriodKey = (typeof PERIOD_KEYS)[number];

export const PERIOD_LABELS: Record<PeriodKey, string> = {
  "all-time": "All time",
  "this-month": "This month",
  "last-month": "Last month",
  "last-3-months": "Last 3 months",
  "last-6-months": "Last 6 months",
  "this-year": "This year",
};

export const CURRENCY_OPTIONS = [
  { code: "IDR", label: "IDR — Indonesian Rupiah (Rp)", locale: "id-ID", decimals: 0 },
  { code: "USD", label: "USD — US Dollar ($)", locale: "en-US", decimals: 2 },
  { code: "SGD", label: "SGD — Singapore Dollar (S$)", locale: "en-SG", decimals: 2 },
  { code: "EUR", label: "EUR — Euro (€)", locale: "de-DE", decimals: 2 },
  { code: "GBP", label: "GBP — British Pound (£)", locale: "en-GB", decimals: 2 },
  { code: "AUD", label: "AUD — Australian Dollar (A$)", locale: "en-AU", decimals: 2 },
  { code: "JPY", label: "JPY — Japanese Yen (¥)", locale: "ja-JP", decimals: 0 },
  { code: "MYR", label: "MYR — Malaysian Ringgit (RM)", locale: "ms-MY", decimals: 2 },
] as const;

export type CurrencyCode = (typeof CURRENCY_OPTIONS)[number]["code"];

export type TransactionType = "expense" | "income";
export type TransactionSource = "manual" | "csv" | "document" | "google-drive";
export type DocumentStatus = "queued" | "stored" | "review";
export type DocumentSource = "upload" | "google-drive";
export type Cadence = "weekly" | "biweekly" | "monthly" | "quarterly" | "annual";
export type DetectionConfidence = "high" | "likely";

export interface TransactionNetWorthAllocation {
  category: string;
  amount: number;
}

export interface TransactionRecord {
  id: string;
  date: string; // YYYY-MM-DD
  merchant: string;
  category: string;
  amount: number; // positive magnitude
  type: TransactionType;
  account: string;
  tags: string[];
  receipt: boolean;
  source: string;
  fingerprint: string;
  createdAt: string;
  netWorthAllocations?: TransactionNetWorthAllocation[];
}

export interface TransactionInput {
  date: string;
  merchant: string;
  category?: string;
  amount: number;
  type: TransactionType;
  account?: string;
  tags?: string[];
  receipt?: boolean;
  source?: string;
  netWorthAllocations?: TransactionNetWorthAllocation[];
}

export interface TagRecord {
  name: string;
  createdAt: string;
}

export interface RuleRecord {
  id: string;
  whenText: string;
  thenText: string;
  enabled: boolean;
  createdAt: string;
}

export interface DocumentRecord {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  status: DocumentStatus;
  source: string;
  createdAt: string;
}

export interface DocumentInternalRecord extends DocumentRecord {
  objectKey: string;
}

export interface BudgetItem {
  id: string;
  category: string;
  monthlyLimit: number;
  active: boolean;
}

export interface GoalItem {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  dueDate?: string | null;
  note?: string | null;
}

export interface RecurringItem {
  id: string;
  name: string;
  category: string;
  amount: number;
  cadence: Cadence;
  nextDate: string; // YYYY-MM-DD
  account?: string | null;
  active: boolean;
  patternKey?: string | null;
}

export interface SubscriptionItem {
  id: string;
  serviceName: string;
  category: string;
  amount: number;
  cadence: Cadence;
  nextRenewalDate: string; // YYYY-MM-DD
  account?: string | null;
  active: boolean;
  patternKey?: string | null;
}

export interface DetectedRecurringCandidate {
  patternKey: string;
  kind: "subscription" | "recurring";
  merchantDisplay: string;
  normalizedMerchant: string;
  category: string;
  account: string;
  cadence: Cadence;
  occurrenceCount: number;
  confidence: DetectionConfidence;
  averageAmount: number;
  monthlyEquivalent: number;
  nextExpectedDate: string;
  lastDate: string;
  amountVariationPct: number;
  intervalJitterDays: number;
}

export interface DriveFolderMeta {
  folderName: string;
  folderId: string | null;
  folderUrl: string | null;
  configured: boolean;
}

export interface DriveSyncMeta {
  lastSyncedAt: string | null;
  status: "never" | "complete" | "partial" | "error";
  importedCount: number;
  duplicateCount: number;
  storedFileCount: number;
  reviewCount: number;
  errors: string[];
}

export interface KasvynSettings {
  categories: string[];
  incomeCategories: string[];
  accounts: string[];
  goals: GoalItem[];
  budgets: BudgetItem[];
  subscriptions: SubscriptionItem[];
  recurring: RecurringItem[];
  dismissedPatterns: string[];
  assetsTotal: number;
  liabilitiesTotal: number;
  netWorthConfigured: boolean;
  netWorthItems: NetWorthItem[];
  netWorthCategoryAllocations: NetWorthCategoryAllocation[];
  selectedPeriod: PeriodKey;
  currency: CurrencyCode;
  timezone: string;
  driveFolder: DriveFolderMeta;
  driveSync: DriveSyncMeta;
  processedFileIds: string[];
  driveResetAt: string | null;
  dismissedUpdateVersion: string | null;
  freshStart: boolean;
}

export interface KasvynStatePayload {
  transactions: TransactionRecord[];
  tags: TagRecord[];
  rules: RuleRecord[];
  settings: KasvynSettings;
  documents: DocumentRecord[];
  storageBackend: "supabase" | "local-dev";
}

export interface PreferencesUpdatePayload {
  categories?: string[];
  incomeCategories?: string[];
  accounts?: string[];
  tags?: string[];
  rules?: RuleRecord[];
  goals?: GoalItem[];
  budgets?: BudgetItem[];
  subscriptions?: SubscriptionItem[];
  recurring?: RecurringItem[];
  dismissedPatterns?: string[];
  assetsTotal?: number;
  liabilitiesTotal?: number;
  netWorthConfigured?: boolean;
  netWorthItems?: NetWorthItem[];
  netWorthCategoryAllocations?: NetWorthCategoryAllocation[];
  selectedPeriod?: PeriodKey;
  currency?: CurrencyCode;
  timezone?: string;
  dismissedUpdateVersion?: string | null;
  removeTagFromTransactions?: string;
}

export class StorageUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageUnavailableError";
  }
}

export function isValidPeriodKey(value: unknown): value is PeriodKey {
  return typeof value === "string" && (PERIOD_KEYS as readonly string[]).includes(value);
}

export function isValidCurrencyCode(value: unknown): value is CurrencyCode {
  return (
    typeof value === "string" &&
    CURRENCY_OPTIONS.some((item) => item.code === value)
  );
}
