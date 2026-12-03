import { describe, expect, it } from "vitest";

import {
  computeDeveloperPersona,
  WEEKDAY_NAMES,
  type ActivityMix,
  type TopRepo,
  type WeekdayActivity,
} from "@/core";

function makeWeekdays(counts: [number, number, number, number, number, number, number]): WeekdayActivity[] {
  return WEEKDAY_NAMES.map((label, weekday) => ({
    weekday,
    label,
    contributions: counts[weekday],
  }));
}

const zeroMix: ActivityMix = {
  commits: 0,
  pullRequests: 0,
  issues: 0,
  reviews: 0,
  repositoriesCreated: 0,
  restrictedContributions: 0,
};

function makeRepo(nameWithOwner: string, commits: number): TopRepo {
  return {
    nameWithOwner,
    url: `https://github.com/${nameWithOwner}`,
    isPrivate: false,
    commits,
    primaryLanguage: null,
  };
}

describe("computeDeveloperPersona", () => {
  it("returns null for 0-contribution accounts", () => {
    expect(
      computeDeveloperPersona({
        totalContributions: 0,
        weekdayBreakdown: makeWeekdays([0, 0, 0, 0, 0, 0, 0]),
        activityMix: zeroMix,
        topRepos: [],
        totalActiveRepos: 0,
        totalTrackedRepoCommits: 0,
      }),
    ).toBeNull();
  });

  it("classifies Weekend Craftsperson (Weekend Warrior + Deep Focus)", () => {
    const persona = computeDeveloperPersona({
      totalContributions: 100,
      weekdayBreakdown: makeWeekdays([25, 10, 10, 10, 10, 10, 25]), // 50% weekend
      activityMix: { ...zeroMix, commits: 90, pullRequests: 10 },
      topRepos: [makeRepo("dev/flagship", 80), makeRepo("dev/side", 10)],
      totalActiveRepos: 2,
      totalTrackedRepoCommits: 90,
    });

    expect(persona?.id).toBe("weekend-craftsperson");
    expect(persona?.traits.map((t) => t.label)).toEqual([
      "Weekend Warrior",
      "Shipper",
      "Deep Focus",
    ]);
  });

  it("classifies Weekend Explorer (Weekend Warrior + Repo Hopper)", () => {
    const persona = computeDeveloperPersona({
      totalContributions: 100,
      weekdayBreakdown: makeWeekdays([20, 12, 12, 12, 12, 12, 20]), // 40% weekend
      activityMix: { ...zeroMix, commits: 100 },
      topRepos: [
        makeRepo("dev/r1", 20),
        makeRepo("dev/r2", 20),
        makeRepo("dev/r3", 20),
        makeRepo("dev/r4", 20),
        makeRepo("dev/r5", 20),
      ],
      totalActiveRepos: 5,
      totalTrackedRepoCommits: 100,
    });

    expect(persona?.id).toBe("weekend-explorer");
    expect(persona?.traits.map((t) => t.label)).toEqual([
      "Weekend Warrior",
      "Shipper",
      "Repo Hopper",
    ]);
  });

  it("classifies Core Maintainer (Weekday + Reviewer + Deep Focus)", () => {
    const persona = computeDeveloperPersona({
      totalContributions: 200,
      weekdayBreakdown: makeWeekdays([5, 40, 40, 40, 40, 30, 5]),
      activityMix: { ...zeroMix, commits: 80, pullRequests: 20, reviews: 75 },
      topRepos: [makeRepo("org/core", 70), makeRepo("org/docs", 10)],
      totalActiveRepos: 2,
      totalTrackedRepoCommits: 80,
    });

    expect(persona?.id).toBe("core-maintainer");
    expect(persona?.traits.map((t) => t.label)).toEqual([
      "Weekday Grinder",
      "Reviewer",
      "Deep Focus",
    ]);
  });

  it("classifies Review Champion when reviews lead across multiple repos", () => {
    const persona = computeDeveloperPersona({
      totalContributions: 180,
      weekdayBreakdown: makeWeekdays([0, 36, 36, 36, 36, 36, 0]),
      activityMix: { ...zeroMix, commits: 50, pullRequests: 15, reviews: 45 },
      topRepos: [
        makeRepo("org/a", 20),
        makeRepo("org/b", 15),
        makeRepo("org/c", 15),
      ],
      totalActiveRepos: 3,
      totalTrackedRepoCommits: 50,
    });

    expect(persona?.id).toBe("review-champion");
  });

  it("classifies Polyglot Repo Hopper for weekday shippers across many repos", () => {
    const persona = computeDeveloperPersona({
      totalContributions: 150,
      weekdayBreakdown: makeWeekdays([5, 28, 28, 28, 28, 28, 5]),
      activityMix: { ...zeroMix, commits: 140, pullRequests: 0, reviews: 0 },
      topRepos: [
        makeRepo("org/a", 20),
        makeRepo("org/b", 20),
        makeRepo("org/c", 20),
        makeRepo("org/d", 20),
        makeRepo("org/e", 20),
      ],
      totalActiveRepos: 7,
      totalTrackedRepoCommits: 140,
    });

    expect(persona?.id).toBe("repo-hopper");
  });

  it("handles 0-PR users deterministically without NaN or missing evidence", () => {
    const inputs = {
      totalContributions: 50,
      weekdayBreakdown: makeWeekdays([0, 10, 10, 10, 10, 10, 0]),
      activityMix: { ...zeroMix, commits: 50, pullRequests: 0, reviews: 0 },
      topRepos: [
        makeRepo("me/a", 20),
        makeRepo("me/b", 15),
        makeRepo("me/c", 15),
      ],
      totalActiveRepos: 3,
      totalTrackedRepoCommits: 50,
    };

    const first = computeDeveloperPersona(inputs);
    const second = computeDeveloperPersona(inputs);

    expect(first).toEqual(second);
    expect(first?.id).toBe("weekday-shipper");
    expect(first?.traits.every((t) => t.evidence.length > 0)).toBe(true);
  });

  it("classifies private-majority accounts honestly as Stealth builders instead of over-indexing on 1 visible repo", () => {
    const weekdayStealth = computeDeveloperPersona({
      totalContributions: 1649,
      weekdayBreakdown: makeWeekdays([42, 199, 295, 420, 233, 360, 100]),
      activityMix: {
        ...zeroMix,
        commits: 4,
        pullRequests: 1,
        repositoriesCreated: 1,
        restrictedContributions: 1643,
      },
      topRepos: [makeRepo("dev/public-only", 4)],
      totalActiveRepos: 1,
      totalTrackedRepoCommits: 4,
    });

    expect(weekdayStealth?.id).toBe("stealth-weekday-builder");
    expect(weekdayStealth?.title).toBe("Stealth Weekday Builder");
    expect(weekdayStealth?.traits.map((t) => t.label)).toEqual([
      "Weekday Grinder",
      "Private Builder",
      "Stealth Mode",
    ]);

    const weekendStealth = computeDeveloperPersona({
      totalContributions: 200,
      weekdayBreakdown: makeWeekdays([50, 20, 20, 20, 20, 20, 50]),
      activityMix: {
        ...zeroMix,
        commits: 2,
        restrictedContributions: 198,
      },
      topRepos: [makeRepo("dev/public-only", 2)],
      totalActiveRepos: 1,
      totalTrackedRepoCommits: 2,
    });

    expect(weekendStealth?.id).toBe("stealth-weekend-builder");
  });
});
