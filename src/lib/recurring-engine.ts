import type {
  Cadence,
  DetectedRecurringCandidate,
  DetectionConfidence,
  RecurringItem,
  SubscriptionItem,
  TransactionRecord,
} from "./types";

const SUBSCRIPTION_HINTS = [
  "netflix",
  "spotify",
  "hulu",
  "disney",
  "youtube",
  "icloud",
  "dropbox",
  "adobe",
  "microsoft",
  "amazon prime",
  "patreon",
  "membership",
  "studio",
  "gym",
  "openai",
  "chatgpt",
  "canva",
  "notion",
  "zoom",
  "slack",
  "github",
];

const RECURRING_BILL_HINTS = [
  "mortgage",
  "rent",
  "loan",
  "insurance",
  "utility",
  "utilities",
  "electric",
  "water",
  "internet",
  "phone",
  "mobile",
  "daycare",
  "tuition",
  "lease",
  "car payment",
  "auto payment",
  "hoa",
  "property tax",
];

const CADENCE_WINDOWS: { cadence: Cadence; min: number; max: number }[] = [
  { cadence: "weekly", min: 5, max: 9 },
  { cadence: "biweekly", min: 12, max: 17 },
  { cadence: "monthly", min: 24, max: 40 },
  { cadence: "quarterly", min: 75, max: 110 },
  { cadence: "annual", min: 330, max: 400 },
];

/**
 * Section 9.1: Lowercase and trim merchant names, remove punctuation,
 * remove terminal # plus digits, collapse whitespace, and remove long
 * reference-number digit sequences.
 */
export function normalizeMerchantForPattern(merchant: string): string {
  return merchant
    .toLowerCase()
    .trim()
    .replace(/#\s*\d+\s*$/g, " ")
    .replace(/\b\d{4,}\b/g, " ")
    .replace(/\d{5,}/g, " ")
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function classifyIntervalCadence(days: number): Cadence | null {
  for (const w of CADENCE_WINDOWS) {
    if (days >= w.min && days <= w.max) return w.cadence;
  }
  return null;
}

export function toMonthlyEquivalent(amount: number, cadence: Cadence): number {
  let monthly: number;
  switch (cadence) {
    case "weekly":
      monthly = (amount * 52) / 12;
      break;
    case "biweekly":
      monthly = (amount * 26) / 12;
      break;
    case "monthly":
      monthly = amount;
      break;
    case "quarterly":
      monthly = amount / 3;
      break;
    case "annual":
      monthly = amount / 12;
      break;
  }
  return Math.round(monthly * 100) / 100;
}

function parseUtcDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatUtcDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function diffDays(earlierIso: string, laterIso: string): number {
  const ms = parseUtcDate(laterIso).getTime() - parseUtcDate(earlierIso).getTime();
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

function daysInUtcMonth(year: number, month0Based: number): number {
  return new Date(Date.UTC(year, month0Based + 1, 0)).getUTCDate();
}

/**
 * Calendar-aware next occurrence date, preserving day-of-month where possible.
 */
export function computeNextExpectedDate(
  lastDateIso: string,
  cadence: Cadence,
  preferredDayOfMonth?: number
): string {
  const dt = parseUtcDate(lastDateIso);
  if (cadence === "weekly") {
    dt.setUTCDate(dt.getUTCDate() + 7);
    return formatUtcDate(dt);
  }
  if (cadence === "biweekly") {
    dt.setUTCDate(dt.getUTCDate() + 14);
    return formatUtcDate(dt);
  }

  const monthsToAdd =
    cadence === "monthly" ? 1 : cadence === "quarterly" ? 3 : 12;
  const anchorDay = preferredDayOfMonth ?? dt.getUTCDate();
  const totalMonths = dt.getUTCFullYear() * 12 + dt.getUTCMonth() + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = totalMonths % 12;
  const clampedDay = Math.min(anchorDay, daysInUtcMonth(targetYear, targetMonth));
  return formatUtcDate(new Date(Date.UTC(targetYear, targetMonth, clampedDay)));
}

function containsHint(haystack: string, hints: string[]): boolean {
  const normalized = ` ${haystack.toLowerCase()} `;
  return hints.some((hint) => {
    if (hint.includes(" ")) {
      return normalized.includes(hint);
    }
    const regex = new RegExp(`(^|[^a-z0-9])${hint}([^a-z0-9]|$)`, "i");
    return regex.test(haystack) || haystack.toLowerCase().includes(hint);
  });
}

function computeMedian(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function detectRecurringAndSubscriptions(params: {
  transactions: TransactionRecord[];
  dismissedPatterns: string[];
  confirmedRecurring: RecurringItem[];
  confirmedSubscriptions: SubscriptionItem[];
}): {
  subscriptions: DetectedRecurringCandidate[];
  recurring: DetectedRecurringCandidate[];
  all: DetectedRecurringCandidate[];
} {
  const dismissedSet = new Set(params.dismissedPatterns);
  const confirmedPatternKeys = new Set<string>();
  const confirmedNormalizedNames = new Set<string>();

  for (const item of params.confirmedRecurring) {
    if (item.patternKey) confirmedPatternKeys.add(item.patternKey);
    const norm = normalizeMerchantForPattern(item.name);
    if (norm) confirmedNormalizedNames.add(`recurring:${norm}`);
  }
  for (const item of params.confirmedSubscriptions) {
    if (item.patternKey) confirmedPatternKeys.add(item.patternKey);
    const norm = normalizeMerchantForPattern(item.serviceName);
    if (norm) confirmedNormalizedNames.add(`subscription:${norm}`);
  }

  // Group real expense transactions by normalized merchant
  const groups = new Map<string, TransactionRecord[]>();
  for (const tx of params.transactions) {
    if (tx.type !== "expense") continue;
    const norm = normalizeMerchantForPattern(tx.merchant);
    if (!norm) continue;
    const list = groups.get(norm) ?? [];
    list.push(tx);
    groups.set(norm, list);
  }

  const subscriptions: DetectedRecurringCandidate[] = [];
  const recurring: DetectedRecurringCandidate[] = [];

  for (const [normalizedMerchant, txs] of groups.entries()) {
    // Collapse same-day duplicate/split dates to unique dates using latest record per date
    const byDate = new Map<string, TransactionRecord[]>();
    for (const tx of txs) {
      const list = byDate.get(tx.date) ?? [];
      list.push(tx);
      byDate.set(tx.date, list);
    }

    const uniqueDates = Array.from(byDate.keys()).sort();
    if (uniqueDates.length < 2) continue;

    // Consecutive-day intervals
    const intervals: number[] = [];
    for (let i = 1; i < uniqueDates.length; i++) {
      intervals.push(diffDays(uniqueDates[i - 1], uniqueDates[i]));
    }

    // Determine dominant cadence window
    const cadenceCounts = new Map<Cadence, number>();
    for (const gap of intervals) {
      const c = classifyIntervalCadence(gap);
      if (c) {
        cadenceCounts.set(c, (cadenceCounts.get(c) ?? 0) + 1);
      }
    }

    let dominantCadence: Cadence | null = null;
    let dominantCount = 0;
    for (const [cadence, count] of cadenceCounts.entries()) {
      if (count > dominantCount) {
        dominantCadence = cadence;
        dominantCount = count;
      }
    }

    if (!dominantCadence) continue;
    // Dominant interval must represent at least half of intervals (and median must fit window)
    const medianInterval = computeMedian(intervals);
    const medianCadence = classifyIntervalCadence(medianInterval);
    if (medianCadence !== dominantCadence || dominantCount / intervals.length < 0.5) {
      continue;
    }

    // Representative amounts per unique date
    const amounts = uniqueDates.map((d) => {
      const dayList = byDate.get(d)!;
      return dayList.reduce((sum, item) => sum + item.amount, 0);
    });
    const avgAmount =
      amounts.reduce((sum, v) => sum + v, 0) / amounts.length;
    if (avgAmount <= 0) continue;

    // Average amount variation percentage
    const meanAbsDev =
      amounts.reduce((sum, v) => sum + Math.abs(v - avgAmount), 0) /
      amounts.length;
    const amountVariationPct = (meanAbsDev / avgAmount) * 100;

    // Collect combined category + tag + merchant text for hints
    const sortedTxs = [...txs].sort((a, b) => b.date.localeCompare(a.date));
    const latestTx = sortedTxs[0];
    const allCategories = txs.map((t) => t.category.toLowerCase()).join(" ");
    const allTags = txs.flatMap((t) => t.tags).join(" ").toLowerCase();
    const combinedText = `${normalizedMerchant} ${allCategories} ${allTags}`;

    const hasSubHint =
      allCategories.includes("subscription") ||
      allTags.includes("subscription") ||
      containsHint(normalizedMerchant, SUBSCRIPTION_HINTS);

    const hasRecurringHint =
      !hasSubHint && containsHint(combinedText, RECURRING_BILL_HINTS);

    let kind: "subscription" | "recurring" | null = null;
    if (hasSubHint) {
      if (amountVariationPct <= 20) {
        kind = "subscription";
      }
    } else if (hasRecurringHint) {
      if (amountVariationPct <= 35) {
        kind = "recurring";
      }
    } else {
      // Section 9.5 false-positive protection:
      // No strong hint -> >= 3 stable monthly/quarterly/annual occurrences with <= 3% amount variation
      const isLongCadence =
        dominantCadence === "monthly" ||
        dominantCadence === "quarterly" ||
        dominantCadence === "annual";
      if (
        uniqueDates.length >= 3 &&
        isLongCadence &&
        amountVariationPct <= 3
      ) {
        kind = "recurring";
      }
    }

    if (!kind) continue;

    const patternKey = `${kind}:${normalizedMerchant}:${dominantCadence}`;
    if (
      dismissedSet.has(patternKey) ||
      confirmedPatternKeys.has(patternKey) ||
      confirmedNormalizedNames.has(`${kind}:${normalizedMerchant}`)
    ) {
      continue;
    }

    // Interval jitter: max deviation from median interval
    const intervalJitterDays = Math.max(
      ...intervals.map((i) => Math.abs(i - medianInterval))
    );

    const confidence: DetectionConfidence =
      uniqueDates.length >= 3 &&
      amountVariationPct <= 12 &&
      intervalJitterDays <= 5
        ? "high"
        : "likely";

    const dayNumbers = uniqueDates.map((d) => Number(d.slice(8, 10)));
    const preferredDay = Math.round(computeMedian(dayNumbers));
    const lastDate = uniqueDates[uniqueDates.length - 1];
    const nextExpectedDate = computeNextExpectedDate(
      lastDate,
      dominantCadence,
      preferredDay
    );

    const roundedAvg = Math.round(avgAmount * 100) / 100;
    const candidate: DetectedRecurringCandidate = {
      patternKey,
      kind,
      merchantDisplay: latestTx.merchant,
      normalizedMerchant,
      category:
        latestTx.category && latestTx.category !== "Needs review"
          ? latestTx.category
          : kind === "subscription"
            ? "Subscriptions"
            : "Utilities",
      account: latestTx.account,
      cadence: dominantCadence,
      occurrenceCount: uniqueDates.length,
      confidence,
      averageAmount: roundedAvg,
      monthlyEquivalent: toMonthlyEquivalent(roundedAvg, dominantCadence),
      nextExpectedDate,
      lastDate,
      amountVariationPct: Math.round(amountVariationPct * 10) / 10,
      intervalJitterDays: Math.round(intervalJitterDays * 10) / 10,
    };

    if (kind === "subscription") {
      subscriptions.push(candidate);
    } else {
      recurring.push(candidate);
    }
  }

  subscriptions.sort((a, b) => b.monthlyEquivalent - a.monthlyEquivalent);
  recurring.sort((a, b) => b.monthlyEquivalent - a.monthlyEquivalent);

  return {
    subscriptions,
    recurring,
    all: [...subscriptions, ...recurring],
  };
}
