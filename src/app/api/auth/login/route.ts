import { NextResponse } from "next/server";
import { verifyOwnerCredentials } from "@/lib/auth";
import { getRawSettingValue } from "@/lib/db";
import { createSessionToken, getSessionCookieOptions } from "@/lib/session";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { email?: string; password?: string };
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    let overrideHash: string | null = null;
    try {
      const stored = await getRawSettingValue<unknown>("ownerPasswordHashOverride");
      if (typeof stored === "string" && stored.trim()) {
        overrideHash = stored.trim();
      }
    } catch {
      // Fall back to env OWNER_PASSWORD_HASH if DB is unreachable
    }

    const ok = verifyOwnerCredentials(email, password, overrideHash);
    if (!ok) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const token = await createSessionToken(email.toLowerCase());
    const response = NextResponse.json({
      ok: true,
      email: email.toLowerCase(),
    });
    response.cookies.set({
      ...getSessionCookieOptions(),
      value: token,
    });
    return response;
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unable to sign in. Check server auth configuration.",
      },
      { status: 500 }
    );
  }
}
