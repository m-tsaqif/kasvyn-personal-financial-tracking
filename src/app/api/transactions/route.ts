import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import {
  deleteTransactionById,
  getFullState,
  updateTransactionById,
  upsertSettingsKeys,
} from "@/lib/db";
import { computeNetWorthSyncAfterTransactions } from "@/lib/format";
import {
  normalizeTags,
  processAndInsertTransactions,
} from "@/lib/transactions-engine";
import { handleApiError } from "@/lib/api-helpers";
import type { TransactionInput } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await requireOwnerSession();
    const body = (await request.json()) as
      | TransactionInput
      | { transactions?: TransactionInput[] };

    const inputs: TransactionInput[] = Array.isArray(
      (body as { transactions?: TransactionInput[] }).transactions
    )
      ? (body as { transactions: TransactionInput[] }).transactions
      : [body as TransactionInput];

    if (inputs.length === 0) {
      return NextResponse.json(
        { error: "At least one transaction is required." },
        { status: 400 }
      );
    }

    const state = await getFullState();
    const allKnownCategories = Array.from(
      new Set([
        ...state.settings.categories,
        ...state.settings.incomeCategories,
      ])
    );
    const result = await processAndInsertTransactions(
      inputs,
      allKnownCategories
    );

    // If a single manual transaction failed validation, return 400 with readable reason
    if (inputs.length === 1 && result.skippedCount === 1 && result.insertedCount === 0) {
      return NextResponse.json(
        { error: result.errors[0] || "Invalid transaction input." },
        { status: 400 }
      );
    }

    if (result.inserted.length > 0) {
      const nwPatch = computeNetWorthSyncAfterTransactions({
        settings: state.settings,
        transactions: result.inserted,
        direction: "apply",
      });
      if (nwPatch) {
        await upsertSettingsKeys({
          netWorthItems: nwPatch.netWorthItems,
          assetsTotal: nwPatch.assetsTotal,
          liabilitiesTotal: nwPatch.liabilitiesTotal,
          netWorthConfigured: nwPatch.netWorthConfigured,
          netWorthCategoryAllocations: nwPatch.netWorthCategoryAllocations,
        });
      }
    }

    return NextResponse.json(result, { status: result.insertedCount > 0 ? 201 : 200 });
  } catch (err) {
    return handleApiError(err, "Failed to save transaction(s).");
  }
}

export async function PATCH(request: Request) {
  try {
    await requireOwnerSession();
    const body = (await request.json()) as {
      id?: string;
      category?: string;
      tags?: string[];
    };

    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) {
      return NextResponse.json(
        { error: "Transaction ID is required." },
        { status: 400 }
      );
    }

    const updates: { category?: string; tags?: string[] } = {};
    if (body.category !== undefined) {
      const cat = typeof body.category === "string" ? body.category.trim() : "";
      if (!cat) {
        return NextResponse.json(
          { error: "Category cannot be empty." },
          { status: 400 }
        );
      }
      updates.category = cat;
    }

    if (body.tags !== undefined) {
      if (!Array.isArray(body.tags)) {
        return NextResponse.json(
          { error: "Tags must be an array of strings." },
          { status: 400 }
        );
      }
      updates.tags = normalizeTags(body.tags);
    }

    if (updates.category === undefined && updates.tags === undefined) {
      return NextResponse.json(
        { error: "Provide category and/or tags to update." },
        { status: 400 }
      );
    }

    const saved = await updateTransactionById(id, updates);
    if (!saved) {
      return NextResponse.json(
        { error: "Transaction not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ transaction: saved });
  } catch (err) {
    return handleApiError(err, "Failed to update transaction.");
  }
}

export async function DELETE(request: Request) {
  try {
    await requireOwnerSession();
    const url = new URL(request.url);
    let id = url.searchParams.get("id")?.trim() ?? "";

    if (!id) {
      const body = (await request.json().catch(() => ({}))) as { id?: string };
      id = typeof body.id === "string" ? body.id.trim() : "";
    }

    if (!id) {
      return NextResponse.json(
        { error: "Exact transaction ID is required." },
        { status: 400 }
      );
    }

    const deletedTx = await deleteTransactionById(id);
    if (!deletedTx) {
      return NextResponse.json(
        { error: "Transaction not found." },
        { status: 404 }
      );
    }

    if (
      deletedTx.netWorthAllocations &&
      deletedTx.netWorthAllocations.length > 0
    ) {
      const state = await getFullState();
      const nwPatch = computeNetWorthSyncAfterTransactions({
        settings: state.settings,
        transactions: [deletedTx],
        direction: "revert",
      });
      if (nwPatch) {
        await upsertSettingsKeys({
          netWorthItems: nwPatch.netWorthItems,
          assetsTotal: nwPatch.assetsTotal,
          liabilitiesTotal: nwPatch.liabilitiesTotal,
          netWorthConfigured: nwPatch.netWorthConfigured,
          netWorthCategoryAllocations: nwPatch.netWorthCategoryAllocations,
        });
      }
    }

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    return handleApiError(err, "Failed to delete transaction.");
  }
}
