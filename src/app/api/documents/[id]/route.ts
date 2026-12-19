import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import { deleteDocumentById, getDocumentInternalById } from "@/lib/db";
import { deleteStoredObject, readObjectBytes } from "@/lib/storage";
import { handleApiError } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireOwnerSession();
    const { id } = await context.params;
    const doc = await getDocumentInternalById(id);
    if (!doc) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }
    const bytes = await readObjectBytes(doc.objectKey);
    const safeFilename = doc.filename.replace(/["\r\n]/g, "_");
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": doc.mimeType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${safeFilename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err, "Failed to download document.");
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireOwnerSession();
    const { id } = await context.params;
    const removed = await deleteDocumentById(id);
    if (!removed) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }
    try {
      await deleteStoredObject(removed.objectKey);
    } catch {
      // Keep metadata deletion consistent even if object was already missing
    }
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    return handleApiError(err, "Failed to delete document.");
  }
}
