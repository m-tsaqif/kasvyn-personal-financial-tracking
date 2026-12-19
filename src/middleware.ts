import { NextResponse, type NextRequest } from "next/server";
import {
  SESSION_COOKIE_NAME,
  verifyBearerTokenEdge,
  verifySessionToken,
} from "./lib/session";

const PUBLIC_EXACT_PATHS = new Set([
  "/login",
  "/forgot-password",
  "/reset-password",
  "/manifest.json",
  "/icon.svg",
  "/favicon.ico",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/session",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/documents/local-upload",
]);

const BEARER_ALLOWED_API_PATHS = [
  "/api/drive-sync",
  "/api/drive-sync/cron",
];

function isStaticAsset(pathname: string): boolean {
  return (
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/icons/") ||
    pathname.endsWith(".png") ||
    pathname.endsWith(".ico") ||
    pathname.endsWith(".svg") ||
    pathname.endsWith(".webmanifest")
  );
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isStaticAsset(pathname) || PUBLIC_EXACT_PATHS.has(pathname)) {
    return NextResponse.next();
  }

  // Allow Bearer-authenticated cron or drive-sync calls
  if (BEARER_ALLOWED_API_PATHS.some((prefix) => pathname === prefix)) {
    const authHeader =
      request.headers.get("authorization") ??
      request.headers.get("oai-sites-authorization");
    if (verifyBearerTokenEdge(authHeader)) {
      return NextResponse.next();
    }
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (session) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const loginUrl = new URL("/login", request.url);
  if (pathname !== "/") {
    loginUrl.searchParams.set("next", pathname);
  }
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
