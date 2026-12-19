import crypto from "crypto";
import {
  getRulesAndTagsAndExistingFingerprints,
  insertTransactionsRaw,
} from "./db";
import { isValidIsoDate } from "./format";
import type {
  RuleRecord,
  TransactionInput,
  TransactionNetWorthAllocation,
  TransactionRecord,
  TransactionType,
} from "./types";

export { isValidIsoDate };

export function normalizeTags(tags?: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of tags) {
    if (typeof item !== "string") continue;
    const cleaned = item.trim();
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(cleaned);
  }
  return out;
}

export function normalizeStringListCaseInsensitive(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (typeof item !== "string") continue;
    const cleaned = item.trim();
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(cleaned);
  }
  return out;
}

/**
 * Exact duplicate fingerprint required by Section 4.4:
 * date + "|" + merchant.trim().toLowerCase() + "|" + amount.toFixed(2) + "|" + account.trim().toLowerCase()
 */
export function buildTransactionFingerprint(params: {
  date: string;
  merchant: string;
  amount: number;
  account: string;
}): string {
  return `${params.date}|${params.merchant.trim().toLowerCase()}|${params.amount.toFixed(2)}|${params.account.trim().toLowerCase()}`;
}

export function validateTransactionInput(
  raw: TransactionInput
): { valid: true; data: Required<TransactionInput> } | { valid: false; error: string } {
  const merchant = typeof raw.merchant === "string" ? raw.merchant.trim() : "";
  if (!merchant) {
    return { valid: false, error: "Merchant or source is required." };
  }

  const date = typeof raw.date === "string" ? raw.date.trim() : "";
  if (!isValidIsoDate(date)) {
    return { valid: false, error: "A valid YYYY-MM-DD date is required." };
  }

  const amountNum = Number(raw.amount);
  if (!Number.isFinite(amountNum) || amountNum <= 0) {
    return { valid: false, error: "Amount must be a positive finite number." };
  }

  const type: TransactionType | null =
    raw.type === "expense" || raw.type === "income" ? raw.type : null;
  if (!type) {
    return { valid: false, error: "Type must be 'expense' or 'income'." };
  }

  const category =
    typeof raw.category === "string" && raw.category.trim()
      ? raw.category.trim()
      : "Needs review";

  const account =
    typeof raw.account === "string" && raw.account.trim()
      ? raw.account.trim()
      : "Imported account";

  const source =
    typeof raw.source === "string" && raw.source.trim()
      ? raw.source.trim()
      : "manual";

  const tags = normalizeTags(raw.tags);
  const receipt = Boolean(raw.receipt);

  const netWorthAllocations: TransactionNetWorthAllocation[] = [];
  if (Array.isArray(raw.netWorthAllocations)) {
    const merged = new Map<string, { category: string; amount: number }>();
    for (const entry of raw.netWorthAllocations) {
      const cat =
        typeof entry?.category === "string" ? entry.category.trim() : "";
      const amt = Number(entry?.amount);
      if (!cat || !Number.isFinite(amt) || amt <= 0) continue;
      const key = cat.toLowerCase();
      const prev = merged.get(key);
      if (prev) {
        prev.amount = Math.round((prev.amount + amt) * 100) / 100;
      } else {
        merged.set(key, { category: cat, amount: Math.round(amt * 100) / 100 });
      }
    }
    netWorthAllocations.push(...merged.values());
  }

  return {
    valid: true,
    data: {
      date,
      merchant,
      category,
      amount: Math.round(amountNum * 100) / 100,
      type,
      account,
      tags,
      receipt,
      source,
      netWorthAllocations,
    },
  };
}

function stripQuotes(s: string): string {
  return s.trim().replace(/^["']|["']$/g, "").trim();
}

export function matchesRuleWhen(
  whenText: string,
  tx: { merchant: string; account: string; source: string; category: string }
): boolean {
  const raw = whenText.trim();
  if (!raw) return false;
  const lowerWhen = raw.toLowerCase();

  // Support OR-separated clauses
  const clauses = lowerWhen
    .split(/\s+or\s+/i)
    .map((c) => c.trim())
    .filter(Boolean);

  for (const clause of clauses) {
    const accountMatch = clause.match(
      /^account\s+(?:contains|includes|is|equals|=)\s+(.+)$/i
    );
    if (accountMatch) {
      const needle = stripQuotes(accountMatch[1]).toLowerCase();
      if (needle && tx.account.toLowerCase().includes(needle)) return true;
      continue;
    }

    const sourceMatch = clause.match(
      /^source\s+(?:contains|includes|is|equals|=)\s+(.+)$/i
    );
    if (sourceMatch) {
      const needle = stripQuotes(sourceMatch[1]).toLowerCase();
      if (needle && tx.source.toLowerCase().includes(needle)) return true;
      continue;
    }

    const merchantExact = clause.match(/^(?:merchant|payee|description)\s+(?:is|equals|=)\s+(.+)$/i);
    if (merchantExact) {
      const needle = stripQuotes(merchantExact[1]).toLowerCase();
      if (needle && tx.merchant.toLowerCase() === needle) return true;
      continue;
    }

    const merchantContains = clause.match(
      /^(?:merchant|payee|description)\s+(?:contains|includes|starts with|has)\s+(.+)$/i
    );
    if (merchantContains) {
      const needle = stripQuotes(merchantContains[1]).toLowerCase();
      if (needle && tx.merchant.toLowerCase().includes(needle)) return true;
      continue;
    }

    // Plain phrase fallback: match merchant substring (or comma-separated terms)
    const terms = clause
      .split(",")
      .map((t) => stripQuotes(t).toLowerCase())
      .filter(Boolean);
    for (const term of terms) {
      if (tx.merchant.toLowerCase().includes(term)) return true;
    }
  }

  return false;
}

export function applyRuleThen(
  thenText: string,
  currentCategory: string,
  currentTags: string[],
  knownCategories: string[]
): { category: string; tags: string[] } {
  const raw = thenText.trim();
  if (!raw) return { category: currentCategory, tags: currentTags };

  let nextCategory = currentCategory;
  const extraTags: string[] = [];

  const knownCatMap = new Map(
    knownCategories.map((c) => [c.trim().toLowerCase(), c.trim()])
  );

  // Split by " and " or ";"
  const parts = raw
    .split(/\s+and\s+|;/i)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    const tagMatch = part.match(
      /^(?:add\s+)?tags?(?:\s+as|\s+to)?\s*[:=]?\s*(.+)$/i
    );
    if (tagMatch) {
      const tagTokens = tagMatch[1]
        .split(",")
        .map((t) => stripQuotes(t).replace(/^#/, ""))
        .filter(Boolean);
      extraTags.push(...tagTokens);
      continue;
    }

    if (part.startsWith("#")) {
      const tagName = stripQuotes(part.slice(1));
      if (tagName) extraTags.push(tagName);
      continue;
    }

    const catMatch = part.match(
      /^(?:set\s+)?(?:categorize\s+as|category(?:\s+to|\s+as)?)\s*[:=]?\s*(.+)$/i
    );
    if (catMatch) {
      const candidate = stripQuotes(catMatch[1]);
      if (candidate) {
        nextCategory = knownCatMap.get(candidate.toLowerCase()) ?? candidate;
      }
      continue;
    }

    // If bare text matches a known category, apply it
    const bare = stripQuotes(part);
    const matchedKnown = knownCatMap.get(bare.toLowerCase());
    if (matchedKnown) {
      nextCategory = matchedKnown;
    } else if (parts.length === 1 && bare) {
      nextCategory = bare;
    }
  }

  return {
    category: nextCategory,
    tags: normalizeTags([...currentTags, ...extraTags]),
  };
}

export function applyEnabledRulesToTransaction(
  tx: Required<TransactionInput>,
  rules: RuleRecord[],
  knownCategories: string[]
): Required<TransactionInput> {
  let category = tx.category;
  let tags = [...tx.tags];

  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (
      matchesRuleWhen(rule.whenText, {
        merchant: tx.merchant,
        account: tx.account,
        source: tx.source,
        category,
      })
    ) {
      const result = applyRuleThen(rule.thenText, category, tags, knownCategories);
      category = result.category;
      tags = result.tags;
    }
  }

  return {
    ...tx,
    category,
    tags,
  };
}

export interface BatchInsertResult {
  inserted: TransactionRecord[];
  insertedCount: number;
  duplicateCount: number;
  skippedCount: number;
  needsReviewCount: number;
  errors: string[];
}

/**
 * Centralized transaction insertion pipeline used by manual entry, CSV import,
 * document extraction, and Google Drive sync.
 * Rules are applied ONLY AFTER duplicate detection (Section 4.4).
 */
export async function processAndInsertTransactions(
  inputs: TransactionInput[],
  knownCategories: string[]
): Promise<BatchInsertResult> {
  const validItems: { data: Required<TransactionInput>; fingerprint: string }[] = [];
  const errors: string[] = [];
  let skippedCount = 0;

  for (const raw of inputs) {
    const check = validateTransactionInput(raw);
    if (!check.valid) {
      skippedCount++;
      if (errors.length < 10) errors.push(check.error);
      continue;
    }
    const fingerprint = buildTransactionFingerprint({
      date: check.data.date,
      merchant: check.data.merchant,
      amount: check.data.amount,
      account: check.data.account,
    });
    validItems.push({ data: check.data, fingerprint });
  }

  if (validItems.length === 0) {
    return {
      inserted: [],
      insertedCount: 0,
      duplicateCount: 0,
      skippedCount,
      needsReviewCount: 0,
      errors,
    };
  }

  const { rules, existingFingerprints } =
    await getRulesAndTagsAndExistingFingerprints(
      validItems.map((i) => i.fingerprint)
    );

  const seenInBatch = new Set<string>(existingFingerprints);
  const toInsert: TransactionRecord[] = [];
  let precheckDuplicates = 0;
  const nowIso = new Date().toISOString();

  for (const item of validItems) {
    if (seenInBatch.has(item.fingerprint)) {
      precheckDuplicates++;
      continue;
    }
    seenInBatch.add(item.fingerprint);

    // Apply enabled categorization rules ONLY after duplicate detection
    const enriched = applyEnabledRulesToTransaction(
      item.data,
      rules,
      knownCategories
    );

    toInsert.push({
      id: crypto.randomUUID(),
      date: enriched.date,
      merchant: enriched.merchant,
      category: enriched.category,
      amount: enriched.amount,
      type: enriched.type,
      account: enriched.account,
      tags: enriched.tags,
      receipt: enriched.receipt,
      source: enriched.source,
      fingerprint: item.fingerprint,
      netWorthAllocations: enriched.netWorthAllocations,
      createdAt: nowIso,
    });
  }

  const dbResult = await insertTransactionsRaw(toInsert);
  const totalDuplicates = precheckDuplicates + dbResult.duplicateCount;
  const needsReviewCount = dbResult.inserted.filter(
    (t) => t.category.toLowerCase() === "needs review"
  ).length;

  return {
    inserted: dbResult.inserted,
    insertedCount: dbResult.inserted.length,
    duplicateCount: totalDuplicates,
    skippedCount,
    needsReviewCount,
    errors,
  };
}
