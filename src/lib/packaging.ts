export interface ValidatedAppOrigin {
  url: string;
  hostname: string;
  origin: string;
  isLocalhost: boolean;
}

export function validatePackagingAppUrl(
  rawUrl: string | undefined,
  options?: { allowHttpLocalhost?: boolean }
): ValidatedAppOrigin {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) {
    throw new Error(
      "KASVYN_APP_URL is required (e.g. https://your-kasvyn.vercel.app)."
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`KASVYN_APP_URL is not a valid URL: "${trimmed}"`);
  }

  const isLocalhost =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "10.0.2.2";

  if (parsed.protocol === "http:") {
    if (!(options?.allowHttpLocalhost && isLocalhost)) {
      throw new Error(
        "Production desktop (.exe) and Android (.apk) builds require an HTTPS KASVYN_APP_URL."
      );
    }
  } else if (parsed.protocol !== "https:") {
    throw new Error(
      `Unsupported protocol "${parsed.protocol}" in KASVYN_APP_URL.`
    );
  }

  return {
    url: parsed.toString().replace(/\/$/, ""),
    hostname: parsed.hostname,
    origin: parsed.origin,
    isLocalhost,
  };
}

export function isAllowedInternalNavigation(
  targetUrl: string,
  appOrigin: string
): boolean {
  try {
    const parsed = new URL(targetUrl);
    return parsed.origin === appOrigin;
  } catch {
    return false;
  }
}
