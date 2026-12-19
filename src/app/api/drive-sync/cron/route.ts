import { NextResponse } from "next/server";
import { isOwnerOrBearerAuthorized } from "@/lib/auth";
import { runGoogleDriveInboxSync } from "@/lib/google-drive";
import { handleApiError } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

async function handleSync(request: Request) {
  try {
    const authorized = await isOwnerOrBearerAuthorized(request);
    if (!authorized) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }
    const result = await runGoogleDriveInboxSync();
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err, "Google Drive sync execution failed.");
  }
}

// Vercel Cron invokes GET with Authorization: Bearer <CRON_SECRET>
export async function GET(request: Request) {
  return handleSync(request);
}

// Manual UI "Sync now" and GitHub Actions invoke POST
export async function POST(request: Request) {
  return handleSync(request);
}
