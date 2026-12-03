import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GitHubApiError } from "@/github/errors";

const fetchContributionSnapshotMock = vi.fn();
const fetchPublicBaselinesMock = vi.fn();

vi.mock("@/github", async () => {
  const actual = await vi.importActual<typeof import("@/github")>("@/github");
  return {
    ...actual,
    fetchContributionSnapshot: (...args: unknown[]) =>
      fetchContributionSnapshotMock(...args),
    fetchPublicBaselines: (...args: unknown[]) =>
      fetchPublicBaselinesMock(...args),
  };
});

import { GET } from "@/app/api/recap/route";

describe("GET /api/recap", () => {
  const originalDefaultUser = process.env.DEFAULT_GITHUB_USERNAME;

  afterEach(() => {
    fetchContributionSnapshotMock.mockReset();
    fetchPublicBaselinesMock.mockReset();
    if (originalDefaultUser === undefined) {
      delete process.env.DEFAULT_GITHUB_USERNAME;
    } else {
      process.env.DEFAULT_GITHUB_USERNAME = originalDefaultUser;
    }
  });

  it("defaults to current UTC year, allows ?year=YYYY override, and includes full PR 3 stats", async () => {
    const currentYear = new Date().getUTCFullYear();
    fetchContributionSnapshotMock.mockResolvedValue({
      username: "octocat",
      name: "Octocat",
      year: currentYear,
      hasAnyRestrictedContributions: false,
      days: [{ date: `${currentYear}-01-10`, count: 5 }],
      activityCounts: { commits: 50, pullRequests: 5, reviews: 2 },
      repositories: [
        {
          nameWithOwner: "octocat/demo",
          url: "https://github.com/octocat/demo",
          isPrivate: false,
          commits: 50,
          primaryLanguage: { name: "TypeScript", color: "#3178c6" },
        },
      ],
    });
    fetchPublicBaselinesMock.mockResolvedValue([
      {
        nameWithOwner: "vitejs/vite",
        url: "https://github.com/vitejs/vite",
        stargazerCount: 70000,
        commitsInYear: 1000,
      },
    ]);

    const defaultRes = await GET(
      new NextRequest("http://localhost:3000/api/recap?username=octocat"),
    );
    expect(defaultRes.status).toBe(200);
    expect(fetchContributionSnapshotMock).toHaveBeenCalledWith({
      username: "octocat",
      year: currentYear,
    });
    expect(fetchPublicBaselinesMock).toHaveBeenCalledWith({
      year: currentYear,
    });
    const defaultBody = await defaultRes.json();
    expect(defaultBody.highlights.activeDays.activeDays).toBe(1);
    expect(defaultBody.comparisons).toHaveLength(1);
    expect(defaultBody.comparisons[0].percentageOfRepo).toBe(5);
    expect(defaultBody.persona).not.toBeNull();

    fetchContributionSnapshotMock.mockResolvedValue({
      username: "octocat",
      name: "Octocat",
      year: 2024,
      hasAnyRestrictedContributions: false,
      days: [{ date: "2024-02-29", count: 3 }],
    });
    fetchPublicBaselinesMock.mockResolvedValue([]);

    const overrideRes = await GET(
      new NextRequest(
        "http://localhost:3000/api/recap?username=octocat&year=2024",
      ),
    );
    expect(overrideRes.status).toBe(200);
    expect(fetchContributionSnapshotMock).toHaveBeenCalledWith({
      username: "octocat",
      year: 2024,
    });
    const body = await overrideRes.json();
    expect(body.year).toBe(2024);
    expect(body.highlights.totalContributions).toBe(3);
    expect(body.highlights.activeDays.totalDays).toBe(366);
    expect(body.highlights.activeDays.isYearToDate).toBe(false);
  });

  it("degrades gracefully with a warning if public baselines fail", async () => {
    fetchContributionSnapshotMock.mockResolvedValue({
      username: "octocat",
      name: "Octocat",
      year: 2025,
      hasAnyRestrictedContributions: false,
      days: [{ date: "2025-06-01", count: 4 }],
    });
    fetchPublicBaselinesMock.mockRejectedValueOnce(
      new GitHubApiError("UPSTREAM_ERROR", 502, "Temporary GitHub outage"),
    );

    const res = await GET(
      new NextRequest(
        "http://localhost:3000/api/recap?username=octocat&year=2025",
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.comparisons).toEqual([]);
    expect(body.warnings).toContain(
      "Public repository baseline comparisons are temporarily unavailable.",
    );
  });

  it("rejects missing username, invalid username, and out-of-range year with 400", async () => {
    delete process.env.DEFAULT_GITHUB_USERNAME;

    const missingUser = await GET(
      new NextRequest("http://localhost:3000/api/recap"),
    );
    expect(missingUser.status).toBe(400);
    expect((await missingUser.json()).error.code).toBe("MISSING_USERNAME");

    const badUser = await GET(
      new NextRequest("http://localhost:3000/api/recap?username=-bad--user-"),
    );
    expect(badUser.status).toBe(400);
    expect((await badUser.json()).error.code).toBe("INVALID_USERNAME");

    const badYear = await GET(
      new NextRequest(
        "http://localhost:3000/api/recap?username=octocat&year=1999",
      ),
    );
    expect(badYear.status).toBe(400);
    expect((await badYear.json()).error.code).toBe("INVALID_YEAR");
  });

  it("maps GitHubApiError statuses cleanly (e.g. 403 OVER_SCOPED_TOKEN, 404 NOT_FOUND)", async () => {
    fetchContributionSnapshotMock.mockRejectedValueOnce(
      new GitHubApiError("OVER_SCOPED_TOKEN", 403, "Refused over-scoped token", {
        disallowedScopes: ["repo"],
      }),
    );

    const overscopedRes = await GET(
      new NextRequest("http://localhost:3000/api/recap?username=octocat"),
    );
    expect(overscopedRes.status).toBe(403);
    expect(await overscopedRes.json()).toEqual({
      error: {
        code: "OVER_SCOPED_TOKEN",
        message: "Refused over-scoped token",
        details: { disallowedScopes: ["repo"] },
      },
    });
  });
});
