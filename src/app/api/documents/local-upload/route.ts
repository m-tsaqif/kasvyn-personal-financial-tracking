import { NextResponse } from "next/server";
import { verifyLocalUploadToken } from "@/lib/auth";
import { isLocalDevStorageEnabled } from "@/lib/db";
import { storeObjectBytes } from "@/lib/storage";
import { MAX_FILE_BYTES } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
  if (!isLocalDevStorageEnabled()) {
    return NextResponse.json({ error: "Not available." }, { status: 404 });
  }

  const url = new URL(request.url);
  const key = url.searchParams.get("key") ?? "";
  const expires = Number(url.searchParams.get("expires") ?? "0");
  const sig = url.searchParams.get("sig") ?? "";

  if (!key || !expires || !sig || !verifyLocalUploadToken(key, expires, sig)) {
    return NextResponse.json(
      { error: "Invalid or expired upload signature." },
      { status: 403 }
    );
  }

  const arrayBuffer = await request.arrayBuffer();
  if (arrayBuffer.byteLength > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: "File exceeds the 20 MB maximum size limit." },
      { status: 413 }
    );
  }

  await storeObjectBytes({
    objectKey: key,
    bytes: Buffer.from(arrayBuffer),
    mimeType: request.headers.get("content-type") || "application/octet-stream",
  });

  return NextResponse.json({ ok: true });
}
