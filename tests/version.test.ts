import { describe, expect, it } from "vitest";
import {
  APP_VERSION,
  DEFAULT_UPSTREAM_GITHUB_REPO,
  compareVersions,
  getUpstreamRepoSlug,
  isNewerVersion,
  parseSemver,
} from "../src/lib/version";

describe("version & upstream update checker", () => {
  it("parses semantic versions with or without a leading v prefix", () => {
    expect(parseSemver("v1.2.3")).toEqual({
      major: 1,
      minor: 2,
      patch: 3,
      prerelease: null,
    });
    expect(parseSemver("2.0.0-beta.1")).toEqual({
      major: 2,
      minor: 0,
      patch: 0,
      prerelease: "beta.1",
    });
    expect(parseSemver("not-a-version")).toBeNull();
  });

  it("compares semantic versions accurately including prereleases", () => {
    expect(isNewerVersion("v1.1.0", "1.0.0")).toBe(true);
    expect(isNewerVersion("1.0.1", "1.0.0")).toBe(true);
    expect(isNewerVersion("2.0.0", "1.9.9")).toBe(true);
    expect(isNewerVersion("1.0.0", "1.0.0")).toBe(false);
    expect(isNewerVersion("0.9.9", "1.0.0")).toBe(false);
    expect(compareVersions("1.1.0", "1.1.0-beta.1")).toBe(1);
    expect(compareVersions("1.1.0-beta.1", "1.1.0")).toBe(-1);
  });

  it("defaults upstream GitHub repo to m-tsaqif/kasvyn-personal-financial-tracking", () => {
    const prev = process.env.UPSTREAM_GITHUB_REPO;
    try {
      delete process.env.UPSTREAM_GITHUB_REPO;
      expect(getUpstreamRepoSlug()).toBe(DEFAULT_UPSTREAM_GITHUB_REPO);
      expect(DEFAULT_UPSTREAM_GITHUB_REPO).toBe(
        "m-tsaqif/kasvyn-personal-financial-tracking"
      );
      expect(parseSemver(APP_VERSION)).not.toBeNull();

      process.env.UPSTREAM_GITHUB_REPO = "invalid slug!";
      expect(getUpstreamRepoSlug()).toBe(DEFAULT_UPSTREAM_GITHUB_REPO);

      process.env.UPSTREAM_GITHUB_REPO = "octocat/custom-fork";
      expect(getUpstreamRepoSlug()).toBe("octocat/custom-fork");
    } finally {
      if (prev === undefined) delete process.env.UPSTREAM_GITHUB_REPO;
      else process.env.UPSTREAM_GITHUB_REPO = prev;
    }
  });
});
