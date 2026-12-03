import { afterEach, describe, expect, it } from "vitest";

import {
  clearGitHubCaches,
  fetchContributionSnapshot,
  GitHubApiError,
  inspectTokenScopes,
  parseOAuthScopes,
} from "@/github";

describe("scope guard (x-oauth-scopes)", () => {
  afterEach(() => {
    clearGitHubCaches();
  });

  it("accepts Fine-Grained PATs with absent or empty x-oauth-scopes", () => {
    expect(inspectTokenScopes(null)).toEqual({
      ok: true,
      tokenKind: "fine-grained-or-unscoped",
      scopes: [],
    });
    expect(inspectTokenScopes("")).toEqual({
      ok: true,
      tokenKind: "fine-grained-or-unscoped",
      scopes: [],
    });
    expect(inspectTokenScopes("   ")).toEqual({
      ok: true,
      tokenKind: "fine-grained-or-unscoped",
      scopes: [],
    });
  });

  it("allows minimal read-only classic scopes with a warning", () => {
    const result = inspectTokenScopes("read:user, read:org");
    expect(result.ok).toBe(true);
    expect(result.tokenKind).toBe("classic-read-only");
    if (result.ok && result.tokenKind === "classic-read-only") {
      expect(result.scopes).toEqual(["read:user", "read:org"]);
      expect(result.warning).toMatch(/Fine-Grained PAT/i);
    }
  });

  it("refuses over-scoped classic tokens with write, admin, or code scopes", () => {
    const cases = [
      { header: "repo", expected: ["repo"] },
      { header: "public_repo, read:user", expected: ["public_repo"] },
      {
        header: "read:user, REPO, Write:Packages, workflow",
        expected: ["repo", "write:packages", "workflow"],
      },
      { header: "delete_repo", expected: ["delete_repo"] },
      { header: "admin:org, gist, user", expected: ["admin:org", "gist", "user"] },
    ];

    for (const testCase of cases) {
      const result = inspectTokenScopes(testCase.header);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.tokenKind).toBe("classic-overscoped");
        expect(result.disallowedScopes).toEqual(testCase.expected);
        expect(result.message).toContain("Metadata: Read-only");
      }
    }
  });

  it("normalizes whitespace and casing in parseOAuthScopes", () => {
    expect(parseOAuthScopes("  Read:User , ,  REPO  ")).toEqual([
      "read:user",
      "repo",
    ]);
  });
});

describe("fetchContributionSnapshot", () => {
  afterEach(() => {
    clearGitHubCaches();
  });

  it("fails cleanly when GITHUB_TOKEN is missing", async () => {
    await expect(
      fetchContributionSnapshot({
        username: "octocat",
        year: 2026,
        token: "   ",
      }),
    ).rejects.toMatchObject({
      code: "MISSING_TOKEN",
      status: 401,
    });
  });

  it("refuses an over-scoped classic PAT even when GitHub responds 200", async () => {
    const secretToken = "ghp_super_secret_should_never_appear";
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          data: {
            user: {
              login: "octocat",
              name: "Octocat",
              contributionsCollection: {
                hasAnyRestrictedContributions: false,
                contributionCalendar: { weeks: [] },
              },
            },
          },
        }),
        {
          status: 200,
          headers: {
            "content-type": "application/json",
            "x-oauth-scopes": "repo, workflow",
          },
        },
      );

    try {
      await fetchContributionSnapshot({
        username: "octocat",
        year: 2026,
        token: secretToken,
        fetchImpl: mockFetch,
      });
      expect.unreachable("Expected OVER_SCOPED_TOKEN error");
    } catch (err) {
      expect(err).toBeInstanceOf(GitHubApiError);
      const apiErr = err as GitHubApiError;
      expect(apiErr.code).toBe("OVER_SCOPED_TOKEN");
      expect(apiErr.status).toBe(403);
      expect(apiErr.details?.disallowedScopes).toEqual(["repo", "workflow"]);
      expect(apiErr.message).not.toContain(secretToken);
    }
  });

  it("normalizes calendar, activity counts, and repo languages for a valid Fine-Grained PAT", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          data: {
            user: {
              login: "octocat",
              name: "The Octocat",
              contributionsCollection: {
                hasAnyRestrictedContributions: true,
                restrictedContributionsCount: 3,
                totalCommitContributions: 11,
                totalPullRequestContributions: 2,
                totalIssueContributions: 1,
                totalPullRequestReviewContributions: 4,
                totalRepositoryContributions: 1,
                contributionCalendar: {
                  weeks: [
                    {
                      contributionDays: [
                        { date: "2026-01-01", contributionCount: 4 },
                        { date: "2026-01-02", contributionCount: 0 },
                      ],
                    },
                    {
                      contributionDays: [
                        { date: "2026-01-03", contributionCount: 7 },
                      ],
                    },
                  ],
                },
                commitContributionsByRepository: [
                  {
                    contributions: { totalCount: 11 },
                    repository: {
                      nameWithOwner: "octocat/hello-world",
                      url: "https://github.com/octocat/hello-world",
                      isPrivate: false,
                      primaryLanguage: { name: "TypeScript", color: "#3178c6" },
                      languages: {
                        edges: [
                          {
                            size: 8000,
                            node: { name: "TypeScript", color: "#3178c6" },
                          },
                          {
                            size: 2000,
                            node: { name: "CSS", color: "#563d7c" },
                          },
                        ],
                      },
                    },
                  },
                ],
              },
            },
          },
        }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      );

    const snapshot = await fetchContributionSnapshot({
      username: "octocat",
      year: 2026,
      token: "github_pat_fake_test_token",
      fetchImpl: mockFetch,
    });

    expect(snapshot).toEqual({
      username: "octocat",
      name: "The Octocat",
      year: 2026,
      hasAnyRestrictedContributions: true,
      days: [
        { date: "2026-01-01", count: 4 },
        { date: "2026-01-02", count: 0 },
        { date: "2026-01-03", count: 7 },
      ],
      activityCounts: {
        commits: 11,
        pullRequests: 2,
        issues: 1,
        reviews: 4,
        repositoriesCreated: 1,
        restrictedContributions: 3,
      },
      repositories: [
        {
          nameWithOwner: "octocat/hello-world",
          url: "https://github.com/octocat/hello-world",
          isPrivate: false,
          commits: 11,
          primaryLanguage: { name: "TypeScript", color: "#3178c6" },
          languages: [
            { name: "TypeScript", color: "#3178c6", size: 8000 },
            { name: "CSS", color: "#563d7c", size: 2000 },
          ],
        },
      ],
    });
  });

  it("attaches a non-fatal warning for classic read-only PATs", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          data: {
            user: {
              login: "octocat",
              name: null,
              contributionsCollection: {
                hasAnyRestrictedContributions: false,
                contributionCalendar: { weeks: [] },
              },
            },
          },
        }),
        {
          status: 200,
          headers: {
            "content-type": "application/json",
            "x-oauth-scopes": "read:user",
          },
        },
      );

    const snapshot = await fetchContributionSnapshot({
      username: "octocat",
      year: 2026,
      token: "ghp_classic_readonly",
      fetchImpl: mockFetch,
    });

    expect(snapshot.warnings).toHaveLength(1);
    expect(snapshot.warnings?.[0]).toMatch(/Fine-Grained PAT/i);
  });

  it("maps 401, 404 (GraphQL NOT_FOUND), and rate-limit responses cleanly", async () => {
    const unauthorizedFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ message: "Bad credentials" }), {
        status: 401,
      });

    await expect(
      fetchContributionSnapshot({
        username: "octocat",
        year: 2026,
        token: "github_pat_invalid",
        fetchImpl: unauthorizedFetch,
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED", status: 401 });

    const notFoundFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          data: { user: null },
          errors: [
            {
              type: "NOT_FOUND",
              message: "Could not resolve to a User with the login of 'nope'.",
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );

    await expect(
      fetchContributionSnapshot({
        username: "nope",
        year: 2026,
        token: "github_pat_valid",
        fetchImpl: notFoundFetch,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

    const rateLimitFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
        status: 403,
        headers: {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": "1800000000",
        },
      });

    await expect(
      fetchContributionSnapshot({
        username: "octocat",
        year: 2026,
        token: "github_pat_valid",
        fetchImpl: rateLimitFetch,
      }),
    ).rejects.toMatchObject({ code: "RATE_LIMITED", status: 429 });
  });
});
