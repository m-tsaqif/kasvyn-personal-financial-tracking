import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import {
  getFullState,
  replaceRules,
  replaceTags,
  upsertSettingsKeys,
} from "@/lib/db";
import {
  isValidIsoDate,
  normalizeStringListCaseInsensitive,
} from "@/lib/transactions-engine";
import { handleApiError } from "@/lib/api-helpers";
import {
  isValidCurrencyCode,
  isValidPeriodKey,
  type BudgetItem,
  type Cadence,
  type GoalItem,
  type NetWorthCategoryAllocation,
  type NetWorthItem,
  type PreferencesUpdatePayload,
  type RecurringItem,
  type RuleRecord,
  type SubscriptionItem,
} from "@/lib/types";

export const dynamic = "force-dynamic";

const VALID_CADENCES = new Set<Cadence>([
  "weekly",
  "biweekly",
  "monthly",
  "quarterly",
  "annual",
]);

function normalizeCadence(val: unknown): Cadence {
  return typeof val === "string" && VALID_CADENCES.has(val as Cadence)
    ? (val as Cadence)
    : "monthly";
}

export async function PUT(request: Request) {
  try {
    await requireOwnerSession();
    const body = (await request.json()) as PreferencesUpdatePayload;
    const settingsUpdates: Record<string, unknown> = {};

    if (body.categories !== undefined) {
      if (!Array.isArray(body.categories)) {
        return NextResponse.json({ error: "categories must be an array." }, { status: 400 });
      }
      settingsUpdates.categories = normalizeStringListCaseInsensitive(body.categories);
    }

    if (body.incomeCategories !== undefined) {
      if (!Array.isArray(body.incomeCategories)) {
        return NextResponse.json(
          { error: "incomeCategories must be an array." },
          { status: 400 }
        );
      }
      settingsUpdates.incomeCategories = normalizeStringListCaseInsensitive(
        body.incomeCategories
      );
    }

    if (body.accounts !== undefined) {
      if (!Array.isArray(body.accounts)) {
        return NextResponse.json({ error: "accounts must be an array." }, { status: 400 });
      }
      settingsUpdates.accounts = normalizeStringListCaseInsensitive(body.accounts);
    }

    if (body.dismissedPatterns !== undefined) {
      if (!Array.isArray(body.dismissedPatterns)) {
        return NextResponse.json(
          { error: "dismissedPatterns must be an array." },
          { status: 400 }
        );
      }
      settingsUpdates.dismissedPatterns = normalizeStringListCaseInsensitive(
        body.dismissedPatterns
      );
    }

    if (body.budgets !== undefined) {
      if (!Array.isArray(body.budgets)) {
        return NextResponse.json({ error: "budgets must be an array." }, { status: 400 });
      }
      const cleanBudgets: BudgetItem[] = [];
      const seenCats = new Set<string>();
      for (const item of body.budgets) {
        const category = typeof item?.category === "string" ? item.category.trim() : "";
        const monthlyLimit = Number(item?.monthlyLimit);
        if (!category || !Number.isFinite(monthlyLimit) || monthlyLimit <= 0) {
          return NextResponse.json(
            { error: "Each budget must have a category and a positive monthly limit." },
            { status: 400 }
          );
        }
        const key = category.toLowerCase();
        if (seenCats.has(key)) continue;
        seenCats.add(key);
        cleanBudgets.push({
          id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
          category,
          monthlyLimit: Math.round(monthlyLimit * 100) / 100,
          active: item.active !== false,
        });
      }
      settingsUpdates.budgets = cleanBudgets;
    }

    if (body.goals !== undefined) {
      if (!Array.isArray(body.goals)) {
        return NextResponse.json({ error: "goals must be an array." }, { status: 400 });
      }
      const cleanGoals: GoalItem[] = [];
      for (const item of body.goals) {
        const name = typeof item?.name === "string" ? item.name.trim() : "";
        const targetAmount = Number(item?.targetAmount);
        const currentAmount = Number(item?.currentAmount ?? 0);
        if (
          !name ||
          !Number.isFinite(targetAmount) ||
          targetAmount <= 0 ||
          !Number.isFinite(currentAmount) ||
          currentAmount < 0
        ) {
          return NextResponse.json(
            { error: "Each goal needs a name, positive target amount, and non-negative current amount." },
            { status: 400 }
          );
        }
        const dueDate =
          typeof item.dueDate === "string" && isValidIsoDate(item.dueDate.trim())
            ? item.dueDate.trim()
            : null;
        cleanGoals.push({
          id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
          name,
          targetAmount: Math.round(targetAmount * 100) / 100,
          currentAmount: Math.round(currentAmount * 100) / 100,
          dueDate,
          note: typeof item.note === "string" && item.note.trim() ? item.note.trim() : null,
        });
      }
      settingsUpdates.goals = cleanGoals;
    }

    if (body.recurring !== undefined) {
      if (!Array.isArray(body.recurring)) {
        return NextResponse.json({ error: "recurring must be an array." }, { status: 400 });
      }
      const cleanRecurring: RecurringItem[] = [];
      for (const item of body.recurring) {
        const name = typeof item?.name === "string" ? item.name.trim() : "";
        const category = typeof item?.category === "string" && item.category.trim() ? item.category.trim() : "Other";
        const amount = Number(item?.amount);
        const nextDate = typeof item?.nextDate === "string" ? item.nextDate.trim() : "";
        if (!name || !Number.isFinite(amount) || amount <= 0 || !isValidIsoDate(nextDate)) {
          return NextResponse.json(
            { error: "Each recurring payment needs name, positive amount, and valid nextDate." },
            { status: 400 }
          );
        }
        cleanRecurring.push({
          id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
          name,
          category,
          amount: Math.round(amount * 100) / 100,
          cadence: normalizeCadence(item.cadence),
          nextDate,
          account: typeof item.account === "string" && item.account.trim() ? item.account.trim() : null,
          active: item.active !== false,
          patternKey: typeof item.patternKey === "string" ? item.patternKey : null,
        });
      }
      settingsUpdates.recurring = cleanRecurring;
    }

    if (body.subscriptions !== undefined) {
      if (!Array.isArray(body.subscriptions)) {
        return NextResponse.json({ error: "subscriptions must be an array." }, { status: 400 });
      }
      const cleanSubs: SubscriptionItem[] = [];
      for (const item of body.subscriptions) {
        const serviceName =
          typeof item?.serviceName === "string" ? item.serviceName.trim() : "";
        const category =
          typeof item?.category === "string" && item.category.trim()
            ? item.category.trim()
            : "Subscriptions";
        const amount = Number(item?.amount);
        const nextRenewalDate =
          typeof item?.nextRenewalDate === "string" ? item.nextRenewalDate.trim() : "";
        if (
          !serviceName ||
          !Number.isFinite(amount) ||
          amount <= 0 ||
          !isValidIsoDate(nextRenewalDate)
        ) {
          return NextResponse.json(
            { error: "Each subscription needs serviceName, positive amount, and valid nextRenewalDate." },
            { status: 400 }
          );
        }
        cleanSubs.push({
          id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
          serviceName,
          category,
          amount: Math.round(amount * 100) / 100,
          cadence: normalizeCadence(item.cadence),
          nextRenewalDate,
          account: typeof item.account === "string" && item.account.trim() ? item.account.trim() : null,
          active: item.active !== false,
          patternKey: typeof item.patternKey === "string" ? item.patternKey : null,
        });
      }
      settingsUpdates.subscriptions = cleanSubs;
    }

    if (body.netWorthItems !== undefined) {
      if (!Array.isArray(body.netWorthItems)) {
        return NextResponse.json(
          { error: "netWorthItems must be an array." },
          { status: 400 }
        );
      }
      const cleanItems: NetWorthItem[] = [];
      let sumAssets = 0;
      let sumLiabilities = 0;

      for (const item of body.netWorthItems) {
        const name = typeof item?.name === "string" ? item.name.trim() : "";
        const type = item?.type === "liability" ? "liability" : item?.type === "asset" ? "asset" : null;
        const account =
          typeof item?.account === "string" && item.account.trim()
            ? item.account.trim()
            : typeof item?.category === "string" && item.category.trim()
              ? item.category.trim()
              : name;
        const amount = Number(item?.amount);

        if (!name || !type || !Number.isFinite(amount) || amount < 0) {
          return NextResponse.json(
            {
              error:
                "Each net worth entry needs a name, valid type (asset/liability), and non-negative amount.",
            },
            { status: 400 }
          );
        }

        const rounded = Math.round(amount * 100) / 100;
        if (type === "liability") sumLiabilities += rounded;
        else sumAssets += rounded;

        cleanItems.push({
          id:
            typeof item.id === "string" && item.id.trim()
              ? item.id.trim()
              : crypto.randomUUID(),
          name,
          type,
          category: account,
          account,
          amount: rounded,
          note:
            typeof item.note === "string" && item.note.trim()
              ? item.note.trim()
              : null,
        });
      }

      settingsUpdates.netWorthItems = cleanItems;
      if (body.assetsTotal === undefined) {
        settingsUpdates.assetsTotal = Math.round(sumAssets * 100) / 100;
      }
      if (body.liabilitiesTotal === undefined) {
        settingsUpdates.liabilitiesTotal = Math.round(sumLiabilities * 100) / 100;
      }
      if (body.netWorthConfigured === undefined) {
        settingsUpdates.netWorthConfigured = cleanItems.length > 0;
      }
    }

    if (body.netWorthCategoryAllocations !== undefined) {
      if (!Array.isArray(body.netWorthCategoryAllocations)) {
        return NextResponse.json(
          { error: "netWorthCategoryAllocations must be an array." },
          { status: 400 }
        );
      }
      const cleanAllocations: NetWorthCategoryAllocation[] = [];
      const seenCats = new Set<string>();
      for (const item of body.netWorthCategoryAllocations) {
        const category =
          typeof item?.category === "string" ? item.category.trim() : "";
        const amount = Number(item?.amount ?? 0);
        if (!category || !Number.isFinite(amount) || amount < 0) {
          return NextResponse.json(
            {
              error:
                "Each net worth category allocation needs a category name and non-negative amount.",
            },
            { status: 400 }
          );
        }
        const key = category.toLowerCase();
        if (seenCats.has(key)) continue;
        seenCats.add(key);
        cleanAllocations.push({
          id:
            typeof item.id === "string" && item.id.trim()
              ? item.id.trim()
              : crypto.randomUUID(),
          category,
          amount: Math.round(amount * 100) / 100,
        });
      }
      settingsUpdates.netWorthCategoryAllocations = cleanAllocations;
    }

    if (body.assetsTotal !== undefined) {
      const n = Number(body.assetsTotal);
      if (!Number.isFinite(n) || n < 0) {
        return NextResponse.json({ error: "assetsTotal must be a non-negative number." }, { status: 400 });
      }
      settingsUpdates.assetsTotal = Math.round(n * 100) / 100;
    }

    if (body.liabilitiesTotal !== undefined) {
      const n = Number(body.liabilitiesTotal);
      if (!Number.isFinite(n) || n < 0) {
        return NextResponse.json({ error: "liabilitiesTotal must be a non-negative number." }, { status: 400 });
      }
      settingsUpdates.liabilitiesTotal = Math.round(n * 100) / 100;
    }

    if (body.netWorthConfigured !== undefined) {
      settingsUpdates.netWorthConfigured = Boolean(body.netWorthConfigured);
    }

    if (body.selectedPeriod !== undefined) {
      if (!isValidPeriodKey(body.selectedPeriod)) {
        return NextResponse.json(
          { error: "Invalid selectedPeriod value." },
          { status: 400 }
        );
      }
      settingsUpdates.selectedPeriod = body.selectedPeriod;
    }

    if (body.currency !== undefined) {
      if (!isValidCurrencyCode(body.currency)) {
        return NextResponse.json(
          { error: "Unsupported currency code." },
          { status: 400 }
        );
      }
      settingsUpdates.currency = body.currency;
    }

    if (body.timezone !== undefined) {
      const tz = typeof body.timezone === "string" ? body.timezone.trim() : "";
      if (!tz) {
        return NextResponse.json({ error: "Invalid timezone." }, { status: 400 });
      }
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: tz });
      } catch {
        return NextResponse.json({ error: "Unrecognized IANA timezone." }, { status: 400 });
      }
      settingsUpdates.timezone = tz;
    }

    if (body.dismissedUpdateVersion !== undefined) {
      settingsUpdates.dismissedUpdateVersion =
        typeof body.dismissedUpdateVersion === "string" &&
        body.dismissedUpdateVersion.trim()
          ? body.dismissedUpdateVersion.trim().slice(0, 64)
          : null;
    }

    if (Object.keys(settingsUpdates).length > 0) {
      await upsertSettingsKeys(settingsUpdates);
    }

    if (body.tags !== undefined) {
      if (!Array.isArray(body.tags)) {
        return NextResponse.json({ error: "tags must be an array." }, { status: 400 });
      }
      const cleanTags = normalizeStringListCaseInsensitive(body.tags);
      await replaceTags(cleanTags, body.removeTagFromTransactions);
    }

    if (body.rules !== undefined) {
      if (!Array.isArray(body.rules)) {
        return NextResponse.json({ error: "rules must be an array." }, { status: 400 });
      }
      const now = new Date().toISOString();
      const cleanRules: RuleRecord[] = [];
      for (const r of body.rules) {
        const whenText = typeof r?.whenText === "string" ? r.whenText.trim() : "";
        const thenText = typeof r?.thenText === "string" ? r.thenText.trim() : "";
        if (!whenText || !thenText) {
          return NextResponse.json(
            { error: "Each rule requires both whenText and thenText." },
            { status: 400 }
          );
        }
        cleanRules.push({
          id: typeof r.id === "string" && r.id.trim() ? r.id.trim() : crypto.randomUUID(),
          whenText,
          thenText,
          enabled: r.enabled !== false,
          createdAt: typeof r.createdAt === "string" && r.createdAt ? r.createdAt : now,
        });
      }
      await replaceRules(cleanRules);
    }

    const updated = await getFullState();
    return NextResponse.json({
      settings: updated.settings,
      tags: updated.tags,
      rules: updated.rules,
      transactions: body.removeTagFromTransactions ? updated.transactions : undefined,
    });
  } catch (err) {
    return handleApiError(err, "Failed to update preferences.");
  }
}
