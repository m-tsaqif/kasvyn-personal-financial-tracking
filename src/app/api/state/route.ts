import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import {
  getFullState,
  listAllDocumentObjectKeys,
  wipeDatabaseState,
} from "@/lib/db";
import { purgeAllStoredObjects } from "@/lib/storage";
import { handleApiError } from "@/lib/api-helpers";
import { WIPE_CONFIRMATION_VALUE } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireOwnerSession();
    const state = await getFullState();
    return NextResponse.json(state);
  } catch (err) {
    return handleApiError(err, "Failed to load Kasvyn state.");
  }
}

export async function DELETE(request: Request) {
  try {
    await requireOwnerSession();
    const body = (await request.json().catch(() => ({}))) as {
      confirm?: unknown;
    };

    if (body.confirm !== WIPE_CONFIRMATION_VALUE) {
      return NextResponse.json(
        {
          error: `Confirmation mismatch. You must provide exact value "${WIPE_CONFIRMATION_VALUE}".`,
        },
        { status: 400 }
      );
    }

    const keys = await listAllDocumentObjectKeys();
    const deletedObjectsCount = await purgeAllStoredObjects(keys);
    const { driveResetAt, settings } = await wipeDatabaseState();

    return NextResponse.json({
      ok: true,
      message: "All Kasvyn database records and stored document copies have been erased.",
      deletedObjectsCount,
      driveResetAt,
      settings,
    });
  } catch (err) {
    return handleApiError(err, "Failed to erase Kasvyn data.");
  }
}
