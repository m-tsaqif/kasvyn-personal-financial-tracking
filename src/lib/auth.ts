import crypto from "crypto";
import { cookies } from "next/headers";
import {
  SESSION_COOKIE_NAME,
  verifyBearerTokenEdge,
  verifySessionToken,
  type SessionPayload,
} from "./session";

const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .scryptSync(password, salt, SCRYPT_KEYLEN)
    .toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const trimmed = storedHash.trim();
  const sep = trimmed.includes(":") ? ":" : "$";
  const parts = trimmed.split(sep);
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function verifyOwnerCredentials(
  email: string,
  password: string,
  overridePasswordHash?: string | null
): boolean {
  const configuredEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
  const effectiveHash =
    overridePasswordHash?.trim() || process.env.OWNER_PASSWORD_HASH?.trim();
  if (!configuredEmail || !effectiveHash) {
    throw new Error(
      "OWNER_EMAIL or OWNER_PASSWORD_HASH is missing. Run `npm run setup:auth`."
    );
  }
  const normalizedEmail = email.trim().toLowerCase();
  const emailBufA = Buffer.from(normalizedEmail);
  const emailBufB = Buffer.from(configuredEmail);
  const emailMatches =
    emailBufA.length === emailBufB.length &&
    crypto.timingSafeEqual(emailBufA, emailBufB);
  const passwordMatches = verifyPasswordHash(password, effectiveHash);
  return emailMatches && passwordMatches;
}

export function isOwnerEmail(email: string): boolean {
  const configuredEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (!configuredEmail) return false;
  const normalizedEmail = email.trim().toLowerCase();
  const a = Buffer.from(normalizedEmail);
  const b = Buffer.from(configuredEmail);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function generateResetToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashResetToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashResetToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

export function verifyResetTokenHash(
  rawToken: string,
  expectedHash: string
): boolean {
  if (!rawToken || !expectedHash) return false;
  const computed = Buffer.from(hashResetToken(rawToken), "utf8");
  const expected = Buffer.from(expectedHash.trim(), "utf8");
  return (
    computed.length === expected.length &&
    crypto.timingSafeEqual(computed, expected)
  );
}

export async function getOwnerSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function requireOwnerSession(): Promise<SessionPayload> {
  const session = await getOwnerSession();
  if (!session) {
    throw new Error("UNAUTHORIZED");
  }
  return session;
}

export async function isOwnerOrBearerAuthorized(request: Request): Promise<boolean> {
  const authHeader =
    request.headers.get("authorization") ??
    request.headers.get("oai-sites-authorization");
  if (verifyBearerTokenEdge(authHeader)) {
    return true;
  }
  const session = await getOwnerSession();
  return session !== null;
}

export function signLocalUploadToken(objectKey: string, expiresAtMs: number): string {
  const secret = process.env.AUTH_SECRET?.trim() || "local-dev-secret";
  return crypto
    .createHmac("sha256", secret)
    .update(`${objectKey}:${expiresAtMs}`)
    .digest("hex");
}

export function verifyLocalUploadToken(
  objectKey: string,
  expiresAtMs: number,
  signature: string
): boolean {
  if (Date.now() > expiresAtMs) return false;
  const expected = signLocalUploadToken(objectKey, expiresAtMs);
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
