import { NextResponse } from "next/server";
import { StorageUnavailableError } from "./types";

export function handleApiError(err: unknown, fallbackMessage: string) {
  if (err instanceof StorageUnavailableError) {
    return NextResponse.json(
      { error: err.message || "Storage service is currently unavailable." },
      { status: 503 }
    );
  }
  if (err instanceof Error && err.message === "UNAUTHORIZED") {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }
  const message =
    err instanceof Error && err.message ? err.message : fallbackMessage;
  return NextResponse.json({ error: message }, { status: 400 });
}
