import Papa from "papaparse";
import { isValidIsoDate } from "./format";
import type { TransactionInput, TransactionType } from "./types";

export interface CsvColumnMapping {
  dateColumn: string | null;
  merchantColumn: string | null;
  amountColumn: string | null;
  debitColumn: string | null;
  creditColumn: string | null;
  categoryColumn: string | null;
  accountColumn: string | null;
  typeColumn: string | null;
  positiveIsExpense?: boolean;
}

export interface CsvInspectionResult {
  headers: string[];
  sampleRows: Record<string, string>[];
  totalRows: number;
  mapping: CsvColumnMapping;
  needsManualMapping: boolean;
  ambiguousReasons: string[];
}

const DATE_SYNONYMS = [
  "date",
  "transaction date",
  "posting date",
  "post date",
  "trans date",
  "tanggal",
  "tgl",
  "value date",
];

const MERCHANT_SYNONYMS = [
  "merchant",
  "description",
  "payee",
  "name",
  "vendor",
  "memo",
  "keterangan",
  "uraian",
  "details",
  "narrative",
  "transaction",
];

const AMOUNT_SYNONYMS = [
  "amount",
  "nominal",
  "jumlah",
  "total",
  "value",
  "net amount",
  "transaction amount",
];

const DEBIT_SYNONYMS = [
  "debit",
  "withdrawal",
  "outflow",
  "keluar",
  "expense",
  "charge",
  "debet",
];

const CREDIT_SYNONYMS = [
  "credit",
  "deposit",
  "inflow",
  "masuk",
  "income",
  "kredit",
];

const CATEGORY_SYNONYMS = ["category", "kategori", "group"];
const ACCOUNT_SYNONYMS = ["account", "akun", "rekening", "card", "wallet", "bank"];
const TYPE_SYNONYMS = ["type", "tipe", "dr/cr", "cr/dr", "direction", "mutasi"];

function matchHeader(headers: string[], synonyms: string[]): string[] {
  const matches: string[] = [];
  for (const h of headers) {
    const norm = h.trim().toLowerCase().replace(/[_-]+/g, " ");
    if (synonyms.includes(norm)) {
      matches.push(h);
    }
  }
  if (matches.length > 0) return matches;
  // Secondary partial match
  for (const h of headers) {
    const norm = h.trim().toLowerCase().replace(/[_-]+/g, " ");
    if (synonyms.some((syn) => norm.includes(syn))) {
      matches.push(h);
    }
  }
  return matches;
}

export function normalizeDateString(raw: string): string | null {
  const s = (raw || "").trim();
  if (!s) return null;

  // 1. YYYY-MM-DD or YYYY/MM/DD (with optional time suffix)
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const candidate = `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
    return isValidIsoDate(candidate) ? candidate : null;
  }

  // 2. DD/MM/YYYY or MM/DD/YYYY or DD-MM-YYYY
  const slashMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (slashMatch) {
    const p1 = Number(slashMatch[1]);
    const p2 = Number(slashMatch[2]);
    let year = Number(slashMatch[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;

    let month: number;
    let day: number;
    if (p1 > 12 && p2 <= 12) {
      day = p1;
      month = p2;
    } else if (p2 > 12 && p1 <= 12) {
      month = p1;
      day = p2;
    } else {
      // Standardize MM/DD when ambiguous unless slash with Indonesia/DD-MM; check both valid
      month = p1;
      day = p2;
    }
    const candidate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return isValidIsoDate(candidate) ? candidate : null;
  }

  // 3. Natural date e.g. "Jan 15, 2026" or "15 Jan 2026"
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    const dt = new Date(parsed);
    const candidate = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
    return isValidIsoDate(candidate) ? candidate : null;
  }

  return null;
}

export function parseLocalizedAmount(raw: string): number | null {
  if (typeof raw !== "string") return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;

  let negative = false;
  if (cleaned.startsWith("(") && cleaned.endsWith(")")) {
    negative = true;
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (cleaned.startsWith("-")) {
    negative = true;
    cleaned = cleaned.slice(1).trim();
  } else if (cleaned.startsWith("+")) {
    cleaned = cleaned.slice(1).trim();
  }

  // Strip currency codes & symbols
  cleaned = cleaned
    .replace(/^(rp|idr|usd|sgd|eur|gbp|aud|myr|jpy)\.?/i, "")
    .replace(/[$€£¥\s]/g, "");

  if (!cleaned || !/\d/.test(cleaned)) return null;

  // Handle European/Indonesian format "1.250.000,50" vs US "1,250,000.50"
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  if (lastComma > lastDot) {
    // Comma is likely decimal separator unless followed by 3 digits and no dots
    const afterComma = cleaned.slice(lastComma + 1);
    if (lastDot !== -1 || afterComma.length <= 2) {
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      cleaned = cleaned.replace(/,/g, "");
    }
  } else if (lastDot > lastComma) {
    // If multiple dots (e.g., "1.250.000"), dots are thousands separators
    const dotCount = (cleaned.match(/\./g) || []).length;
    if (dotCount > 1) {
      cleaned = cleaned.replace(/\./g, "").replace(/,/g, "");
    } else {
      cleaned = cleaned.replace(/,/g, "");
    }
  }

  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return negative ? -Math.abs(num) : num;
}

export function inspectCsvText(csvText: string): CsvInspectionResult {
  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });

  const headers = (parsed.meta.fields ?? []).filter((h) => h.length > 0);
  const rows = parsed.data ?? [];

  const dateMatches = matchHeader(headers, DATE_SYNONYMS);
  const merchantMatches = matchHeader(headers, MERCHANT_SYNONYMS);
  const amountMatches = matchHeader(headers, AMOUNT_SYNONYMS);
  const debitMatches = matchHeader(headers, DEBIT_SYNONYMS);
  const creditMatches = matchHeader(headers, CREDIT_SYNONYMS);
  const categoryMatches = matchHeader(headers, CATEGORY_SYNONYMS);
  const accountMatches = matchHeader(headers, ACCOUNT_SYNONYMS);
  const typeMatches = matchHeader(headers, TYPE_SYNONYMS);

  const ambiguousReasons: string[] = [];

  if (dateMatches.length === 0) {
    ambiguousReasons.push("Could not detect a Date column.");
  } else if (dateMatches.length > 1) {
    ambiguousReasons.push(
      `Multiple Date columns detected (${dateMatches.join(", ")}).`
    );
  }

  if (merchantMatches.length === 0) {
    ambiguousReasons.push("Could not detect a Merchant / Description column.");
  } else if (merchantMatches.length > 1) {
    ambiguousReasons.push(
      `Multiple Description columns detected (${merchantMatches.join(", ")}).`
    );
  }

  const hasDebitCredit = debitMatches.length === 1 && creditMatches.length === 1;
  const hasSingleAmount = amountMatches.length === 1;

  if (!hasDebitCredit && !hasSingleAmount) {
    if (amountMatches.length > 1) {
      ambiguousReasons.push(
        `Multiple Amount columns detected (${amountMatches.join(", ")}).`
      );
    } else {
      ambiguousReasons.push(
        "Could not detect an Amount column or Debit/Credit pair."
      );
    }
  }

  const mapping: CsvColumnMapping = {
    dateColumn: dateMatches[0] ?? null,
    merchantColumn: merchantMatches[0] ?? null,
    amountColumn: hasDebitCredit ? null : amountMatches[0] ?? null,
    debitColumn: hasDebitCredit ? debitMatches[0] : null,
    creditColumn: hasDebitCredit ? creditMatches[0] : null,
    categoryColumn: categoryMatches[0] ?? null,
    accountColumn: accountMatches[0] ?? null,
    typeColumn: typeMatches[0] ?? null,
    positiveIsExpense: false,
  };

  return {
    headers,
    sampleRows: rows.slice(0, 6),
    totalRows: rows.length,
    mapping,
    needsManualMapping: ambiguousReasons.length > 0,
    ambiguousReasons,
  };
}

export function parseCsvWithMapping(params: {
  csvText: string;
  mapping: CsvColumnMapping;
  knownCategories: string[];
  defaultAccount?: string;
  source?: "csv" | "google-drive";
  extraTags?: string[];
}): {
  transactions: TransactionInput[];
  skippedCount: number;
  errors: string[];
} {
  const parsed = Papa.parse<Record<string, string>>(params.csvText, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });

  const knownCatMap = new Map(
    params.knownCategories.map((c) => [c.trim().toLowerCase(), c.trim()])
  );

  const transactions: TransactionInput[] = [];
  const errors: string[] = [];
  let skippedCount = 0;

  const { mapping } = params;
  const rows = parsed.data ?? [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rawDate = mapping.dateColumn ? String(row[mapping.dateColumn] ?? "") : "";
    const rawMerchant = mapping.merchantColumn
      ? String(row[mapping.merchantColumn] ?? "").trim()
      : "";

    const isoDate = normalizeDateString(rawDate);
    if (!isoDate || !rawMerchant) {
      skippedCount++;
      if (errors.length < 10) {
        errors.push(`Row ${i + 2}: missing valid date or merchant.`);
      }
      continue;
    }

    let amount = 0;
    let type: TransactionType | null = null;

    if (mapping.debitColumn || mapping.creditColumn) {
      const debitVal = mapping.debitColumn
        ? parseLocalizedAmount(String(row[mapping.debitColumn] ?? ""))
        : null;
      const creditVal = mapping.creditColumn
        ? parseLocalizedAmount(String(row[mapping.creditColumn] ?? ""))
        : null;

      if (debitVal !== null && Math.abs(debitVal) > 0) {
        amount = Math.abs(debitVal);
        type = "expense";
      } else if (creditVal !== null && Math.abs(creditVal) > 0) {
        amount = Math.abs(creditVal);
        type = "income";
      }
    } else if (mapping.amountColumn) {
      const val = parseLocalizedAmount(String(row[mapping.amountColumn] ?? ""));
      if (val !== null && val !== 0) {
        amount = Math.abs(val);
        const rawType = mapping.typeColumn
          ? String(row[mapping.typeColumn] ?? "").trim().toLowerCase()
          : "";

        if (
          rawType.includes("debit") ||
          rawType === "dr" ||
          rawType === "db" ||
          rawType.includes("expense") ||
          rawType.includes("out")
        ) {
          type = "expense";
        } else if (
          rawType.includes("credit") ||
          rawType === "cr" ||
          rawType.includes("income") ||
          rawType.includes("in")
        ) {
          type = "income";
        } else if (val < 0) {
          type = mapping.positiveIsExpense ? "income" : "expense";
        } else {
          type = mapping.positiveIsExpense ? "expense" : "income";
        }
      }
    }

    if (!type || amount <= 0 || !Number.isFinite(amount)) {
      skippedCount++;
      if (errors.length < 10) {
        errors.push(`Row ${i + 2}: invalid or zero amount.`);
      }
      continue;
    }

    const rawCategory = mapping.categoryColumn
      ? String(row[mapping.categoryColumn] ?? "").trim()
      : "";
    const resolvedCategory =
      (rawCategory && knownCatMap.get(rawCategory.toLowerCase())) ||
      "Needs review";

    const rawAccount = mapping.accountColumn
      ? String(row[mapping.accountColumn] ?? "").trim()
      : "";
    const account = rawAccount || params.defaultAccount || "Imported account";

    transactions.push({
      date: isoDate,
      merchant: rawMerchant,
      category: resolvedCategory,
      amount: Math.round(amount * 100) / 100,
      type,
      account,
      tags: params.extraTags ?? [],
      receipt: false,
      source: params.source ?? "csv",
    });
  }

  return { transactions, skippedCount, errors };
}
