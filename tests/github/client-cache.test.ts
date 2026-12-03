import { afterEach, describe, expect, it, vi } from "vitest";

import type { ContributionSnapshot, PublicRepoBaseline } from "@/core";
import {
  clearGitHubCaches,
  fetchContributionSnapshot,
  fetchPublicBaselines,
  fingerprintToken,
  TtlCache,
} from "@/github";

function createSnapshotResponse(login = "octocat"): Response {
  return new Response(
    JSON.stringify({
      data: {
        user: {
          login,
          name: "Octocat",
          contributionsCollection: {
            hasAnyRestrictedContributions: false,
            totalCommitContributions: 42,
            contributionCalendar: {
              weeks: [
                {
                  contributionDays: [
                    { date: "2026-01-10", contributionCount: 5 },
                  ],
                },
              ],
            },
          },
        },
      },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function createBaselinesResponse(): Response {
  return new Response(
    JSON.stringify({
      data: {
        vite: {
          nameWithOwner: "vitejs/vite",
          url: "https://github.com/vitejs/vite",
          stargazerCount: 72000,
          defaultBranchRef: { target: { history: { totalCount: 1850 } } },
        },
        react: {
          nameWithOwner: "facebook/react",
          url: "https://github.com/facebook/react",
          stargazerCount: 235000,
          defaultBranchRef: { target: { history: { totalCount: 1420 } } },
        },
        nextjs: {
          nameWithOwner: "vercel/next.js",
          url: "https://github.com/vercel/next.js",
          stargazerCount: 132000,
          defaultBranchRef: { target: { history: { totalCount: 3100 } } },
        },
      },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

describe("TtlCache", () => {
  it("expires entries after TTL and enforces maxEntries bound", () => {
    let now = 1_000;
    const cache = new TtlCache<string>({
      ttlMs: 500,
      maxEntries: 2,
      now: () => now,
    });

    cache.set("a", "first");
    cache.set("b", "second");
    expect(cache.get("a")).toBe("first");

    // Adding a third evicts oldest ("a")
    cache.set("c", "third");
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("b")).toBe("second");
    expect(cache.get("c")).toBe("third");

    // Advance past TTL
    now += 500;
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("c")).toBeUndefined();
  });

  it("fingerprints tokens without exposing the raw secret", () => {
    const token = "github_pat_very_secret_token_value";
    const fp = fingerprintToken(token);
    expect(fp).toHaveLength(16);
    expect(fp).not.toContain("github_pat");
    expect(fp).not.toContain("secret");
    expect(fingerprintToken(token)).toBe(fp);
    expect(fingerprintToken("github_pat_different_token")).not.toBe(fp);
  });
});

describe("GitHub client caching & safety", () => {
  afterEach(() => {
    clearGitHubCaches();
  });

  it("caches user snapshots within TTL and refetches after expiration", async () => {
    let now = 10_000;
    const cache = new TtlCache<ContributionSnapshot>({
      ttlMs: 60_000,
      now: () => now,
    });
    const fetchMock = vi.fn<typeof fetch>(async () => createSnapshotResponse());

    const first = await fetchContributionSnapshot({
      username: "OctoCat",
      year: 2026,
      token: "github_pat_token_a",
      fetchImpl: fetchMock,
      cache,
    });
    const second = await fetchContributionSnapshot({
      username: "octocat", // case-insensitive cache key
      year: 2026,
      token: "github_pat_token_a",
      fetchImpl: fetchMock,
      cache,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);

    // Advance clock past TTL -> refetches
    now += 60_000;
    await fetchContributionSnapshot({
      username: "octocat",
      year: 2026,
      token: "github_pat_token_a",
      fetchImpl: fetchMock,
      cache,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("isolates cache entries by token fingerprint and never caches over-scoped tokens", async () => {
    const cache = new TtlCache<ContributionSnapshot>({ ttlMs: 60_000 });
    const validFetch = vi.fn<typeof fetch>(async () => createSnapshotResponse());

    await fetchContributionSnapshot({
      username: "octocat",
      year: 2026,
      token: "github_pat_valid_token",
      fetchImpl: validFetch,
      cache,
    });
    expect(validFetch).toHaveBeenCalledTimes(1);

    const overscopedFetch = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ data: { user: null } }), {
          status: 200,
          headers: { "x-oauth-scopes": "repo" },
        }),
    );

    // Different (over-scoped) token must NOT hit the previous token's cached snapshot.
    await expect(
      fetchContributionSnapshot({
        username: "octocat",
        year: 2026,
        token: "ghp_overscoped_token",
        fetchImpl: overscopedFetch,
        cache,
      }),
    ).rejects.toMatchObject({ code: "OVER_SCOPED_TOKEN", status: 403 });
    expect(overscopedFetch).toHaveBeenCalledTimes(1);

    // Retry with same over-scoped token must still hit fetch (never cached).
    await expect(
      fetchContributionSnapshot({
        username: "octocat",
        year: 2026,
        token: "ghp_overscoped_token",
        fetchImpl: overscopedFetch,
        cache,
      }),
    ).rejects.toMatchObject({ code: "OVER_SCOPED_TOKEN", status: 403 });
    expect(overscopedFetch).toHaveBeenCalledTimes(2);
  });

  it("fetches, normalizes, and caches public repo baselines per year", async () => {
    const cache = new TtlCache<PublicRepoBaseline[]>({ ttlMs: 60_000 });
    const fetchMock = vi.fn<typeof fetch>(async () => createBaselinesResponse());

    const first = await fetchPublicBaselines({
      year: 2026,
      token: "github_pat_valid",
      fetchImpl: fetchMock,
      cache,
    });
    const second = await fetchPublicBaselines({
      year: 2026,
      token: "github_pat_valid",
      fetchImpl: fetchMock,
      cache,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first).toEqual([
      {
        nameWithOwner: "vitejs/vite",
        url: "https://github.com/vitejs/vite",
        stargazerCount: 72000,
        commitsInYear: 1850,
      },
      {
        nameWithOwner: "facebook/react",
        url: "https://github.com/facebook/react",
        stargazerCount: 235000,
        commitsInYear: 1420,
      },
      {
        nameWithOwner: "vercel/next.js",
        url: "https://github.com/vercel/next.js",
        stargazerCount: 132000,
        commitsInYear: 3100,
      },
    ]);
    expect(second).toEqual(first);
  });

  it("retries with viewer query when querying the authenticated user's own restricted contributions", async () => {
    const cache = new TtlCache<ContributionSnapshot>({ ttlMs: 60_000 });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              viewer: { login: "octocat" },
              user: {
                login: "octocat",
                name: "Octocat",
                contributionsCollection: {
                  hasAnyRestrictedContributions: true,
                  restrictedContributionsCount: 100,
                  totalCommitContributions: 4,
                  contributionCalendar: {
                    weeks: [
                      {
                        contributionDays: [
                          { date: "2026-01-10", contributionCount: 104 },
                        ],
                      },
                    ],
                  },
                  commitContributionsByRepository: [
                    {
                      contributions: { totalCount: 4 },
                      repository: {
                        nameWithOwner: "octocat/public-repo",
                        url: "https://github.com/octocat/public-repo",
                        isPrivate: false,
                        primaryLanguage: null,
                      },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              viewer: {
                login: "octocat",
                name: "Octocat",
                contributionsCollection: {
                  hasAnyRestrictedContributions: false,
                  restrictedContributionsCount: 0,
                  totalCommitContributions: 104,
                  contributionCalendar: {
                    weeks: [
                      {
                        contributionDays: [
                          { date: "2026-01-10", contributionCount: 104 },
                        ],
                      },
                    ],
                  },
                  commitContributionsByRepository: [
                    {
                      contributions: { totalCount: 100 },
                      repository: {
                        nameWithOwner: "octocat/private-repo",
                        url: "https://github.com/octocat/private-repo",
                        isPrivate: true,
                        primaryLanguage: { name: "TypeScript", color: "#3178c6" },
                      },
                    },
                    {
                      contributions: { totalCount: 4 },
                      repository: {
                        nameWithOwner: "octocat/public-repo",
                        url: "https://github.com/octocat/public-repo",
                        isPrivate: false,
                        primaryLanguage: null,
                      },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    const snapshot = await fetchContributionSnapshot({
      username: "octocat",
      year: 2026,
      token: "github_pat_viewer_test",
      fetchImpl: fetchMock,
      cache,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(snapshot.repositories).toHaveLength(2);
    expect(snapshot.repositories?.[0]).toMatchObject({
      nameWithOwner: "octocat/private-repo",
      isPrivate: true,
      commits: 100,
    });
    expect(snapshot.activityCounts?.restrictedContributions).toBe(0);
  });

  it("falls back to VIEWER_PRIVATE_REPOS_QUERY when Fine-Grained PAT keeps contributionsCollection restricted", async () => {
    const cache = new TtlCache<ContributionSnapshot>({ ttlMs: 60_000 });
    const restrictedPayload = {
      login: "octocat",
      name: "Octocat",
      contributionsCollection: {
        hasAnyRestrictedContributions: true,
        restrictedContributionsCount: 250,
        totalCommitContributions: 4,
        contributionCalendar: {
          weeks: [
            {
              contributionDays: [{ date: "2026-01-10", contributionCount: 254 }],
            },
          ],
        },
        commitContributionsByRepository: [
          {
            contributions: { totalCount: 4 },
            repository: {
              nameWithOwner: "octocat/public-repo",
              url: "https://github.com/octocat/public-repo",
              isPrivate: false,
              primaryLanguage: { name: "TypeScript", color: "#3178c6" },
            },
          },
        ],
      },
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              viewer: { id: "U_octocat", login: "octocat" },
              user: restrictedPayload,
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: { viewer: { id: "U_octocat", ...restrictedPayload } },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              prs: { issueCount: 45 },
              issues: { issueCount: 30 },
              viewer: {
                repositories: {
                  nodes: [
                    {
                      nameWithOwner: "octocat/private-app",
                      url: "https://github.com/octocat/private-app",
                      isPrivate: true,
                      createdAt: "2026-03-10T12:00:00Z",
                      primaryLanguage: { name: "Rust", color: "#dea584" },
                      languages: {
                        edges: [
                          {
                            size: 9000,
                            node: { name: "Rust", color: "#dea584" },
                          },
                        ],
                      },
                      defaultBranchRef: {
                        target: { history: { totalCount: 180 } },
                      },
                    },
                    {
                      nameWithOwner: "octocat/idle-private",
                      url: "https://github.com/octocat/idle-private",
                      isPrivate: true,
                      createdAt: "2024-01-01T00:00:00Z",
                      primaryLanguage: null,
                      defaultBranchRef: {
                        target: { history: { totalCount: 0 } },
                      },
                    },
                    {
                      // Collaborator repo created in 2026 must NOT count toward octocat's repositoriesCreated
                      nameWithOwner: "someone-else/shared-private",
                      url: "https://github.com/someone-else/shared-private",
                      isPrivate: true,
                      createdAt: "2026-05-01T00:00:00Z",
                      primaryLanguage: null,
                      defaultBranchRef: {
                        target: { history: { totalCount: 0 } },
                      },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    const snapshot = await fetchContributionSnapshot({
      username: "octocat",
      year: 2026,
      token: "github_pat_fg_private_fallback",
      fetchImpl: fetchMock,
      cache,
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    // Verify the 3rd GraphQL request filters commit history by viewerId.
    const thirdCallBody = JSON.parse(
      String(fetchMock.mock.calls[2]?.[1]?.body ?? "{}"),
    ) as { variables?: { viewerId?: string } };
    expect(thirdCallBody.variables?.viewerId).toBe("U_octocat");

    expect(snapshot.repositories).toHaveLength(2);
    expect(snapshot.repositories?.[1]).toMatchObject({
      nameWithOwner: "octocat/private-app",
      isPrivate: true,
      commits: 180,
      fromPrivateHistory: true,
    });
    expect(snapshot.supplementalPrivateActivity).toEqual({
      pullRequests: 45,
      issues: 30,
      repositoriesCreated: 1,
    });
  });

  it("does not cache degraded private fallback snapshots and surfaces a warning", async () => {
    const cache = new TtlCache<ContributionSnapshot>({ ttlMs: 60_000 });
    const restrictedPayload = {
      login: "octocat",
      name: "Octocat",
      contributionsCollection: {
        hasAnyRestrictedContributions: true,
        restrictedContributionsCount: 100,
        totalCommitContributions: 2,
        contributionCalendar: {
          weeks: [
            {
              contributionDays: [{ date: "2026-01-10", contributionCount: 102 }],
            },
          ],
        },
        commitContributionsByRepository: [],
      },
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      // Call 1: user query
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              viewer: { id: "U_octocat", login: "octocat" },
              user: restrictedPayload,
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      // Call 2: viewer retry
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: { viewer: { id: "U_octocat", ...restrictedPayload } },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      // Call 3: private fallback returns partial GraphQL errors
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: { viewer: { repositories: { nodes: [] } } },
            errors: [{ type: "FORBIDDEN", message: "Resource not accessible" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    const snapshot = await fetchContributionSnapshot({
      username: "octocat",
      year: 2026,
      token: "github_pat_degraded_private",
      fetchImpl: fetchMock,
      cache,
    });

    expect(snapshot.warnings).toContain(
      "Private repository breakdown was partially unavailable; showing available metadata.",
    );
    // Degraded fallback must NOT be written into the TTL cache.
    expect(cache.size).toBe(0);
  });

  it("rejects partial public baseline payloads and never caches them", async () => {
    const cache = new TtlCache<PublicRepoBaseline[]>({ ttlMs: 60_000 });
    const partialErrorFetch = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({
          data: {
            vite: {
              nameWithOwner: "vitejs/vite",
              url: "https://github.com/vitejs/vite",
              stargazerCount: 72000,
              defaultBranchRef: { target: { history: { totalCount: 1850 } } },
            },
            react: null,
            nextjs: null,
          },
          errors: [{ type: "INTERNAL", message: "Transient repo lookup failure" }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    await expect(
      fetchPublicBaselines({
        year: 2026,
        token: "github_pat_partial_baseline",
        fetchImpl: partialErrorFetch,
        cache,
      }),
    ).rejects.toMatchObject({ code: "UPSTREAM_ERROR", status: 502 });
    expect(cache.size).toBe(0);

    const missingRepoFetch = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({
          data: {
            vite: {
              nameWithOwner: "vitejs/vite",
              url: "https://github.com/vitejs/vite",
              stargazerCount: 72000,
              defaultBranchRef: { target: { history: { totalCount: 1850 } } },
            },
            react: null,
            nextjs: null,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    await expect(
      fetchPublicBaselines({
        year: 2026,
        token: "github_pat_partial_baseline",
        fetchImpl: missingRepoFetch,
        cache,
      }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE", status: 502 });
    expect(cache.size).toBe(0);
  });
});
