import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import { checkUpstreamRelease } from "@/lib/version";
import { handleApiError } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireOwnerSession();
    const url = new URL(request.url);
    const forceFresh = url.searchParams.get("force") === "1";
    const result = await checkUpstreamRelease({ forceFresh });
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err, "Unable to check for updates.");
  }
}
