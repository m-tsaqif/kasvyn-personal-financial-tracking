import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import { createDirectUploadTarget } from "@/lib/storage";
import { handleApiError } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await requireOwnerSession();
    const body = (await request.json()) as {
      filename?: string;
      mimeType?: string;
      size?: number;
    };

    const filename = typeof body.filename === "string" ? body.filename.trim() : "";
    const mimeType =
      typeof body.mimeType === "string" && body.mimeType.trim()
        ? body.mimeType.trim()
        : "application/octet-stream";
    const size = Number(body.size);

    if (!filename || !Number.isFinite(size) || size <= 0) {
      return NextResponse.json(
        { error: "Valid filename and positive file size are required." },
        { status: 400 }
      );
    }

    const target = await createDirectUploadTarget({ filename, mimeType, size });
    return NextResponse.json(target);
  } catch (err) {
    return handleApiError(err, "Could not prepare upload URL.");
  }
}
