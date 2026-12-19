import pkg from "../../package.json";

export const APP_VERSION: string = pkg.version || "1.0.0";
export const DEFAULT_UPSTREAM_GITHUB_REPO =
  "m-tsaqif/kasvyn-personal-financial-tracking";

export interface UpdateCheckResult {
  checked: boolean;
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  repo: string;
  releaseUrl: string;
  releaseName: string | null;
  releaseNotes: string | null;
  publishedAt: string | null;
  error?: string;
}

const VALID_REPO_SLUG = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/;

export function getUpstreamRepoSlug(): string {
  const envRepo = process.env.UPSTREAM_GITHUB_REPO?.trim();
  if (envRepo && VALID_REPO_SLUG.test(envRepo)) {
    return envRepo;
  }
  return DEFAULT_UPSTREAM_GITHUB_REPO;
}

export function normalizeVersionString(raw: string): string {
  return raw.trim().replace(/^[vV]/, "");
}

export function parseSemver(
  raw: string
): { major: number; minor: number; patch: number; prerelease: string | null } | null {
  const cleaned = normalizeVersionString(raw);
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? null,
  };
}

/**
 * Returns 1 if version a > b, -1 if a < b, and 0 if equal or unparseable.
 */
export function compareVersions(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  // Stable release ranks higher than a pre-release of the same major.minor.patch
  if (pa.prerelease && !pb.prerelease) return -1;
  if (!pa.prerelease && pb.prerelease) return 1;
  if (pa.prerelease && pb.prerelease) {
    return pa.prerelease.localeCompare(pb.prerelease) === 0
      ? 0
      : pa.prerelease.localeCompare(pb.prerelease) > 0
        ? 1
        : -1;
  }
  return 0;
}

export function isNewerVersion(latest: string, current: string): boolean {
  return compareVersions(latest, current) > 0;
}

function truncateNotes(body: string | null | undefined): string | null {
  if (!body || typeof body !== "string") return null;
  const trimmed = body.trim();
  if (!trimmed) return null;
  return trimmed.length > 1800 ? `${trimmed.slice(0, 1800).trimEnd()}...` : trimmed;
}

export async function checkUpstreamRelease(options?: {
  forceFresh?: boolean;
}): Promise<UpdateCheckResult> {
  const repo = getUpstreamRepoSlug();
  const baseRepoUrl = `https://github.com/${repo}`;
  const releasesPageUrl = `${baseRepoUrl}/releases`;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": `Kasvyn/${APP_VERSION}`,
  };

  const fetchOpts: RequestInit & { next?: { revalidate: number } } = options?.forceFresh
    ? { headers, cache: "no-store" }
    : { headers, next: { revalidate: 86400 } };

  try {
    const releaseRes = await fetch(
      `https://api.github.com/repos/${repo}/releases/latest`,
      fetchOpts
    );

    if (releaseRes.ok) {
      const data = (await releaseRes.json()) as {
        tag_name?: string;
        name?: string;
        body?: string;
        html_url?: string;
        published_at?: string;
        draft?: boolean;
        prerelease?: boolean;
      };

      const rawTag = data.tag_name?.trim() || "";
      const latestVersion = rawTag ? normalizeVersionString(rawTag) : null;
      const updateAvailable = Boolean(
        latestVersion && isNewerVersion(latestVersion, APP_VERSION)
      );

      return {
        checked: true,
        currentVersion: APP_VERSION,
        latestVersion,
        updateAvailable,
        repo,
        releaseUrl: data.html_url || releasesPageUrl,
        releaseName: data.name?.trim() || (latestVersion ? `v${latestVersion}` : null),
        releaseNotes: truncateNotes(data.body),
        publishedAt: data.published_at ?? null,
      };
    }

    // Fallback: if no GitHub Release exists yet (404), inspect Git tags
    if (releaseRes.status === 404) {
      const tagsRes = await fetch(
        `https://api.github.com/repos/${repo}/tags?per_page=15`,
        fetchOpts
      );
      if (tagsRes.ok) {
        const tags = (await tagsRes.json()) as Array<{ name?: string }>;
        const parsedTags = tags
          .map((t) => t.name?.trim() || "")
          .filter((name) => Boolean(parseSemver(name)))
          .sort((a, b) => compareVersions(b, a));

        const topTag = parsedTags[0] ?? null;
        const latestVersion = topTag ? normalizeVersionString(topTag) : null;
        const updateAvailable = Boolean(
          latestVersion && isNewerVersion(latestVersion, APP_VERSION)
        );

        return {
          checked: true,
          currentVersion: APP_VERSION,
          latestVersion,
          updateAvailable,
          repo,
          releaseUrl: topTag
            ? `${baseRepoUrl}/releases/tag/${encodeURIComponent(topTag)}`
            : releasesPageUrl,
          releaseName: topTag,
          releaseNotes: null,
          publishedAt: null,
        };
      }
    }

    return {
      checked: false,
      currentVersion: APP_VERSION,
      latestVersion: null,
      updateAvailable: false,
      repo,
      releaseUrl: releasesPageUrl,
      releaseName: null,
      releaseNotes: null,
      publishedAt: null,
      error: `GitHub returned HTTP ${releaseRes.status}.`,
    };
  } catch {
    return {
      checked: false,
      currentVersion: APP_VERSION,
      latestVersion: null,
      updateAvailable: false,
      repo,
      releaseUrl: releasesPageUrl,
      releaseName: null,
      releaseNotes: null,
      publishedAt: null,
      error: "Unable to reach GitHub right now.",
    };
  }
}
