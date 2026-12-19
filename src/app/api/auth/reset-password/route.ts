import { NextResponse } from "next/server";
import { hashPassword, verifyResetTokenHash } from "@/lib/auth";
import {
  getRawSettingValue,
  upsertSettingsKeys,
  type StoredPasswordResetToken,
} from "@/lib/db";
import { handleApiError } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      token?: unknown;
      newPassword?: unknown;
    };

    const token = typeof body.token === "string" ? body.token.trim() : "";
    const newPassword =
      typeof body.newPassword === "string" ? body.newPassword : "";

    if (!token) {
      return NextResponse.json(
        { error: "Reset link token is missing or invalid." },
        { status: 400 }
      );
    }

    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    const stored = await getRawSettingValue<StoredPasswordResetToken | null>(
      "passwordResetToken"
    );

    if (!stored || !stored.tokenHash || !stored.expiresAt) {
      return NextResponse.json(
        { error: "This reset link is invalid or has already been used." },
        { status: 400 }
      );
    }

    const expiresMs = Date.parse(stored.expiresAt);
    if (Number.isNaN(expiresMs) || Date.now() > expiresMs) {
      await upsertSettingsKeys({ passwordResetToken: null }).catch(() => {});
      return NextResponse.json(
        { error: "This reset link has expired. Please request a new one." },
        { status: 400 }
      );
    }

    if (!verifyResetTokenHash(token, stored.tokenHash)) {
      return NextResponse.json(
        { error: "This reset link is invalid or has already been used." },
        { status: 400 }
      );
    }

    const nextPasswordHash = hashPassword(newPassword);
    await upsertSettingsKeys({
      ownerPasswordHashOverride: nextPasswordHash,
      passwordResetToken: null,
    });

    return NextResponse.json({
      ok: true,
      message: "Password updated successfully. You can now sign in.",
    });
  } catch (err) {
    return handleApiError(err, "Unable to reset password.");
  }
}
