import { NextResponse } from "next/server";
import { generateResetToken, isOwnerEmail } from "@/lib/auth";
import {
  getRawSettingValue,
  upsertSettingsKeys,
  type StoredPasswordResetToken,
} from "@/lib/db";
import { sendPasswordResetEmail } from "@/lib/email";
import { handleApiError } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

const RESET_TTL_MINUTES = 15;
const COOLDOWN_SECONDS = 60;

function resolveAppOrigin(request: Request): string {
  const configured = process.env.KASVYN_APP_URL?.trim();
  const reqUrl = new URL(request.url);
  // Prefer incoming host if on localhost or production domain, fallback to env
  if (reqUrl.origin && reqUrl.origin !== "null") {
    return reqUrl.origin.replace(/\/$/, "");
  }
  if (configured) {
    return configured.replace(/\/$/, "");
  }
  return "http://localhost:3000";
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      email?: unknown;
    };
    const email = typeof body.email === "string" ? body.email.trim() : "";

    if (!email || !email.includes("@")) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const genericSuccess = {
      ok: true,
      message:
        "If that email matches the owner account, a one-time password reset link has been sent. Check your inbox (and spam folder).",
    };

    if (!isOwnerEmail(email)) {
      return NextResponse.json(genericSuccess);
    }

    // Cooldown check to prevent accidental rapid duplicate sends
    const existing = await getRawSettingValue<StoredPasswordResetToken | null>(
      "passwordResetToken"
    );
    if (existing?.createdAt) {
      const elapsedSec = (Date.now() - Date.parse(existing.createdAt)) / 1000;
      if (Number.isFinite(elapsedSec) && elapsedSec < COOLDOWN_SECONDS) {
        const waitSec = Math.ceil(COOLDOWN_SECONDS - elapsedSec);
        return NextResponse.json(
          {
            error: `A reset email was just sent. Please wait ${waitSec} seconds before requesting another.`,
          },
          { status: 429 }
        );
      }
    }

    const ownerEmail = process.env.OWNER_EMAIL!.trim();
    const { rawToken, tokenHash } = generateResetToken();
    const now = Date.now();
    const record: StoredPasswordResetToken = {
      tokenHash,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + RESET_TTL_MINUTES * 60 * 1000).toISOString(),
    };

    await upsertSettingsKeys({ passwordResetToken: record });

    const origin = resolveAppOrigin(request);
    const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(
      rawToken
    )}`;

    try {
      await sendPasswordResetEmail({
        to: ownerEmail,
        resetUrl,
        expiresMinutes: RESET_TTL_MINUTES,
      });
    } catch (emailErr) {
      // Clean up unused token if email sending failed
      await upsertSettingsKeys({ passwordResetToken: null }).catch(() => {});
      return NextResponse.json(
        {
          error:
            emailErr instanceof Error
              ? emailErr.message
              : "Failed to send password reset email via Resend.",
        },
        { status: 503 }
      );
    }

    return NextResponse.json(genericSuccess);
  } catch (err) {
    return handleApiError(err, "Unable to process password reset request.");
  }
}
