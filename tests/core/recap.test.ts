import { describe, expect, it } from "vitest";

import {
  computeRecap,
  dayOfWeekUtc,
  daysInYear,
  formatDayNumberUtc,
  isLeapYear,
  parseUtcDate,
  type ContributionDay,
  type RepoContribution,
} from "@/core";

function buildFullYearDays(
  year: number,
  countForDate: (date: string) => number = () => 0,
): ContributionDay[] {
  const days: ContributionDay[] = [];
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year, 11, 31);

  for (let ms = start; ms <= end; ms += 86_400_000) {
    const iso = new Date(ms).toISOString().slice(0, 10);
    days.push({ date: iso, count: countForDate(iso) });
  }
  return days;
}

describe("parseUtcDate & calendar math", () => {
  it("recognizes leap years including century rules", () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2000)).toBe(true);
    expect(isLeapYear(2025)).toBe(false);
    expect(isLeapYear(2026)).toBe(false);
    expect(isLeapYear(1900)).toBe(false);
    expect(daysInYear(2024)).toBe(366);
    expect(daysInYear(2026)).toBe(365);
  });

  it("rejects impossible calendar dates and malformed strings", () => {
    expect(parseUtcDate("2025-02-29")).toBeNull();
    expect(parseUtcDate("1900-02-29")).toBeNull();
    expect(parseUtcDate("2026-04-31")).toBeNull();
    expect(parseUtcDate("2026-13-01")).toBeNull();
    expect(parseUtcDate("2026-00-10")).toBeNull();
    expect(parseUtcDate("2026-1-1")).toBeNull();
    expect(parseUtcDate("not-a-date")).toBeNull();
  });

  it("computes exact 1-day UTC deltas across leap and DST boundaries", () => {
    const feb28Leap = parseUtcDate("2024-02-28");
    const feb29Leap = parseUtcDate("2024-02-29");
    const mar01Leap = parseUtcDate("2024-03-01");
    expect(feb29Leap!.dayNumber - feb28Leap!.dayNumber).toBe(1);
    expect(mar01Leap!.dayNumber - feb29Leap!.dayNumber).toBe(1);

    const feb28Normal = parseUtcDate("2025-02-28");
    const mar01Normal = parseUtcDate("2025-03-01");
    expect(mar01Normal!.dayNumber - feb28Normal!.dayNumber).toBe(1);

    // US DST spring-forward and fall-back dates must still differ by 1 UTC day.
    const dstSpringBefore = parseUtcDate("2026-03-07");
    const dstSpringDay = parseUtcDate("2026-03-08");
    const dstSpringAfter = parseUtcDate("2026-03-09");
    expect(dstSpringDay!.dayNumber - dstSpringBefore!.dayNumber).toBe(1);
    expect(dstSpringAfter!.dayNumber - dstSpringDay!.dayNumber).toBe(1);

    const dstFallBefore = parseUtcDate("2026-10-31");
    const dstFallDay = parseUtcDate("2026-11-01");
    expect(dstFallDay!.dayNumber - dstFallBefore!.dayNumber).toBe(1);
  });

  it("computes UTC weekday and round-trips dayNumber to ISO string", () => {
    const epoch = parseUtcDate("1970-01-01")!;
    expect(dayOfWeekUtc(epoch.dayNumber)).toBe(4); // Thursday
    expect(formatDayNumberUtc(epoch.dayNumber)).toBe("1970-01-01");

    const leapDay = parseUtcDate("2024-02-29")!;
    expect(dayOfWeekUtc(leapDay.dayNumber)).toBe(4); // Thursday
    expect(formatDayNumberUtc(leapDay.dayNumber)).toBe("2024-02-29");

    const jan2026 = parseUtcDate("2026-01-01")!;
    expect(dayOfWeekUtc(jan2026.dayNumber)).toBe(4); // Thursday
    expect(formatDayNumberUtc(jan2026.dayNumber)).toBe("2026-01-01");
  });
});

describe("computeRecap", () => {
  it("computes highlights, rhythm, and fun fact for a typical year", () => {
    const recap = computeRecap({
      username: "octocat",
      name: "The Octocat",
      year: 2026,
      hasAnyRestrictedContributions: false,
      days: [
        { date: "2026-01-05", count: 2 }, // Mon
        { date: "2026-01-06", count: 3 }, // Tue
        { date: "2026-01-07", count: 0 }, // Wed
        { date: "2026-04-10", count: 4 }, // Fri
        { date: "2026-04-11", count: 12 }, // Sat
        { date: "2026-04-12", count: 1 }, // Sun
        { date: "2026-04-13", count: 5 }, // Mon
        { date: "2026-09-01", count: 8 }, // Tue
      ],
    });

    expect(recap.highlights.totalContributions).toBe(35);
    expect(recap.highlights.longestStreak).toEqual({
      days: 4,
      startDate: "2026-04-10",
      endDate: "2026-04-13",
    });
    expect(recap.highlights.busiestMonth).toEqual({
      month: 4,
      label: "April",
      contributions: 22,
    });
    expect(recap.highlights.activeDays).toEqual({
      activeDays: 7,
      totalDays: 365,
      percentage: 1.9,
      isYearToDate: false,
    });
    expect(recap.rhythm.busiestWeekday).toEqual({
      weekday: 6,
      label: "Saturday",
      contributions: 12,
    });
    expect(recap.rhythm.weekdayBreakdown).toHaveLength(7);
    expect(recap.rhythm.longestBreak).toEqual({
      days: 140,
      startDate: "2026-04-14",
      endDate: "2026-08-31",
    });
    expect(recap.funFacts.busiestDay).toEqual({
      date: "2026-04-11",
      contributions: 12,
    });
  });

  it("handles 0-contribution accounts (empty array and all-zero year)", () => {
    const emptyRecap = computeRecap({
      username: "quiet-dev",
      name: null,
      year: 2026,
      hasAnyRestrictedContributions: false,
      days: [],
    });

    expect(emptyRecap.highlights.totalContributions).toBe(0);
    expect(emptyRecap.highlights.longestStreak).toEqual({
      days: 0,
      startDate: null,
      endDate: null,
    });
    expect(emptyRecap.highlights.busiestMonth).toBeNull();
    expect(emptyRecap.highlights.activeDays).toEqual({
      activeDays: 0,
      totalDays: 365,
      percentage: 0,
      isYearToDate: false,
    });
    expect(emptyRecap.rhythm.longestBreak).toBeNull();
    expect(emptyRecap.rhythm.busiestWeekday).toBeNull();
    expect(emptyRecap.persona).toBeNull();
    expect(emptyRecap.funFacts.busiestDay).toBeNull();

    const allZeroRecap = computeRecap({
      username: "quiet-dev",
      name: null,
      year: 2026,
      hasAnyRestrictedContributions: false,
      days: buildFullYearDays(2026, () => 0),
    });

    expect(allZeroRecap.highlights.totalContributions).toBe(0);
    expect(allZeroRecap.rhythm.longestBreak).toBeNull();
    expect(allZeroRecap.rhythm.busiestWeekday).toBeNull();
    expect(allZeroRecap.persona).toBeNull();
  });

  it("handles a single active day in the year", () => {
    const recap = computeRecap({
      username: "solo-day",
      name: null,
      year: 2026,
      hasAnyRestrictedContributions: false,
      days: buildFullYearDays(2026, (d) => (d === "2026-07-04" ? 1 : 0)),
    });

    expect(recap.highlights.totalContributions).toBe(1);
    expect(recap.highlights.longestStreak).toEqual({
      days: 1,
      startDate: "2026-07-04",
      endDate: "2026-07-04",
    });
    expect(recap.highlights.activeDays).toEqual({
      activeDays: 1,
      totalDays: 365,
      percentage: 0.3,
      isYearToDate: false,
    });
    expect(recap.rhythm.longestBreak).toEqual({
      days: 184,
      startDate: "2026-01-01",
      endDate: "2026-07-03",
    });
    expect(recap.highlights.busiestMonth).toEqual({
      month: 7,
      label: "July",
      contributions: 1,
    });
    expect(recap.funFacts.busiestDay).toEqual({
      date: "2026-07-04",
      contributions: 1,
    });
  });

  it("handles leap year streaks across Feb 29 and full 366-day years with zero break", () => {
    const febStreak = computeRecap({
      username: "leaper",
      name: null,
      year: 2024,
      hasAnyRestrictedContributions: false,
      days: [
        { date: "2024-02-28", count: 1 },
        { date: "2024-02-29", count: 2 },
        { date: "2024-03-01", count: 1 },
      ],
    });

    expect(febStreak.highlights.longestStreak).toEqual({
      days: 3,
      startDate: "2024-02-28",
      endDate: "2024-03-01",
    });
    expect(febStreak.highlights.activeDays.totalDays).toBe(366);

    const fullLeapYear = computeRecap({
      username: "everyday",
      name: null,
      year: 2024,
      hasAnyRestrictedContributions: false,
      days: buildFullYearDays(2024, () => 1),
    });

    expect(fullLeapYear.highlights.totalContributions).toBe(366);
    expect(fullLeapYear.highlights.activeDays).toEqual({
      activeDays: 366,
      totalDays: 366,
      percentage: 100,
      isYearToDate: false,
    });
    expect(fullLeapYear.highlights.longestStreak).toEqual({
      days: 366,
      startDate: "2024-01-01",
      endDate: "2024-12-31",
    });
    expect(fullLeapYear.rhythm.longestBreak).toEqual({
      days: 0,
      startDate: null,
      endDate: null,
    });
  });

  it("caps activeDays and longestBreak at asOfDate for an in-progress year", () => {
    const recap = computeRecap({
      username: "ytd-dev",
      name: null,
      year: 2026,
      asOfDate: "2026-01-10",
      hasAnyRestrictedContributions: false,
      days: [
        { date: "2026-01-01", count: 2 },
        { date: "2026-01-02", count: 2 },
        // Jan 3..Jan 6 missing -> 4-day break
        { date: "2026-01-07", count: 1 },
        { date: "2026-01-08", count: 1 },
        { date: "2026-01-09", count: 1 },
        { date: "2026-01-10", count: 1 },
      ],
    });

    expect(recap.highlights.activeDays).toEqual({
      activeDays: 6,
      totalDays: 10,
      percentage: 60,
      isYearToDate: true,
    });
    // Must NOT treat Jan 11..Dec 31 as a 355-day vacation.
    expect(recap.rhythm.longestBreak).toEqual({
      days: 4,
      startDate: "2026-01-03",
      endDate: "2026-01-06",
    });
  });

  it("excludes adjacent-year calendar week spillover around Dec 31 and Jan 1", () => {
    const recap = computeRecap({
      username: "boundary-dev",
      name: null,
      year: 2026,
      hasAnyRestrictedContributions: true,
      days: [
        { date: "2025-12-30", count: 99 },
        { date: "2025-12-31", count: 99 },
        { date: "2026-01-01", count: 2 },
        { date: "2026-01-02", count: 3 },
        { date: "2026-12-31", count: 4 },
        { date: "2027-01-01", count: 150 },
      ],
    });

    expect(recap.highlights.totalContributions).toBe(9);
    expect(recap.highlights.longestStreak).toEqual({
      days: 2,
      startDate: "2026-01-01",
      endDate: "2026-01-02",
    });
    expect(recap.highlights.busiestMonth).toEqual({
      month: 1,
      label: "January",
      contributions: 5,
    });
    expect(recap.funFacts.busiestDay).toEqual({
      date: "2026-12-31",
      contributions: 4,
    });
    expect(recap.hasAnyRestrictedContributions).toBe(true);
  });

  it("does not bridge streaks across missing dates in the input array", () => {
    const recap = computeRecap({
      username: "gapped",
      name: null,
      year: 2026,
      hasAnyRestrictedContributions: false,
      days: [
        { date: "2026-05-01", count: 3 },
        // 2026-05-02 intentionally omitted
        { date: "2026-05-03", count: 4 },
      ],
    });

    expect(recap.highlights.longestStreak).toEqual({
      days: 1,
      startDate: "2026-05-01",
      endDate: "2026-05-01",
    });
  });

  it("breaks ties deterministically by earliest streak, month, weekday, break, and day", () => {
    const recap = computeRecap({
      username: "tie-breaker",
      name: null,
      year: 2026,
      asOfDate: "2026-01-07",
      hasAnyRestrictedContributions: false,
      days: [
        // 2026-01-01 Thu, 01-02 Fri (zero), 01-03 Sat (5), 01-04 Sun (zero), 01-05 Mon (5)
        { date: "2026-01-05", count: 5 }, // Mon
        { date: "2026-01-03", count: 5 }, // Sat
      ],
    });

    // Both Mon and Sat have 5; Monday (weekday 1) beats Saturday (weekday 6).
    expect(recap.rhythm.busiestWeekday).toEqual({
      weekday: 1,
      label: "Monday",
      contributions: 5,
    });
    // Jan 1..Jan 2 (2 days) ties Jan 6..Jan 7 (2 days); earliest wins.
    expect(recap.rhythm.longestBreak).toEqual({
      days: 2,
      startDate: "2026-01-01",
      endDate: "2026-01-02",
    });

    const multiMonthTies = computeRecap({
      username: "tie-breaker",
      name: null,
      year: 2026,
      hasAnyRestrictedContributions: false,
      days: [
        { date: "2026-08-11", count: 5 },
        { date: "2026-08-10", count: 5 },
        { date: "2026-03-02", count: 5 },
        { date: "2026-03-01", count: 5 },
      ],
    });

    expect(multiMonthTies.highlights.longestStreak).toEqual({
      days: 2,
      startDate: "2026-03-01",
      endDate: "2026-03-02",
    });
    expect(multiMonthTies.highlights.busiestMonth).toEqual({
      month: 3,
      label: "March",
      contributions: 10,
    });
    expect(multiMonthTies.funFacts.busiestDay).toEqual({
      date: "2026-03-01",
      contributions: 5,
    });
  });

  it("handles >25 repositories, deterministic tie-breaking, private repos, and 100-repo cap", () => {
    const repos: RepoContribution[] = Array.from({ length: 35 }, (_, idx) => ({
      nameWithOwner: `acme/repo-${String(idx + 1).padStart(2, "0")}`,
      url: `https://github.com/acme/repo-${String(idx + 1).padStart(2, "0")}`,
      isPrivate: idx % 2 === 0,
      commits: idx < 2 ? 50 : 35 - idx, // repo-01 and repo-02 tie at 50
      primaryLanguage: { name: "TypeScript", color: "#3178c6" },
    }));

    const recap = computeRecap({
      username: "prolific",
      name: "Prolific Dev",
      year: 2026,
      hasAnyRestrictedContributions: true,
      days: [{ date: "2026-02-01", count: 100 }],
      repositories: repos,
      activityCounts: {
        commits: 600,
        pullRequests: 0,
        issues: 5,
        reviews: 0,
        repositoriesCreated: 4,
        restrictedContributions: 25,
      },
    });

    expect(recap.topRepos.totalActiveRepos).toBe(35);
    expect(recap.topRepos.cappedAtMaxRepositories).toBe(false);
    expect(recap.topRepos.items).toHaveLength(5);
    expect(recap.topRepos.items.map((r) => r.nameWithOwner)).toEqual([
      "acme/repo-01",
      "acme/repo-02",
      "acme/repo-03",
      "acme/repo-04",
      "acme/repo-05",
    ]);
    expect(recap.topRepos.items[0].isPrivate).toBe(true);
    expect(recap.topRepos.items[1].isPrivate).toBe(false);
    expect(recap.activityMix).toEqual({
      commits: 600,
      pullRequests: 0,
      issues: 5,
      reviews: 0,
      repositoriesCreated: 4,
      restrictedContributions: 25,
    });

    const hundredRepos: RepoContribution[] = Array.from(
      { length: 100 },
      (_, idx) => ({
        nameWithOwner: `org/r-${idx}`,
        url: `https://github.com/org/r-${idx}`,
        isPrivate: false,
        commits: 1,
        primaryLanguage: null,
      }),
    );
    const cappedRecap = computeRecap({
      username: "hundred",
      name: null,
      year: 2026,
      hasAnyRestrictedContributions: false,
      days: [{ date: "2026-01-01", count: 100 }],
      repositories: hundredRepos,
    });
    expect(cappedRecap.topRepos.cappedAtMaxRepositories).toBe(true);
    expect(cappedRecap.topLanguages.items).toEqual([]);
  });

  it("computes commit-weighted active-repo languages with fallback and no-language zero-division safety", () => {
    const recap = computeRecap({
      username: "polyglot",
      name: null,
      year: 2026,
      hasAnyRestrictedContributions: false,
      days: [{ date: "2026-03-10", count: 200 }],
      repositories: [
        {
          nameWithOwner: "polyglot/web-app",
          url: "https://github.com/polyglot/web-app",
          isPrivate: false,
          commits: 100,
          primaryLanguage: { name: "TypeScript", color: "#3178c6" },
          languages: [
            { name: "TypeScript", color: "#3178c6", size: 7500 },
            { name: "CSS", color: "#563d7c", size: 2500 },
          ],
        },
        {
          nameWithOwner: "polyglot/ml-scripts",
          url: "https://github.com/polyglot/ml-scripts",
          isPrivate: true,
          commits: 100,
          primaryLanguage: { name: "Python", color: "#3572a5" },
          languages: [], // falls back to primaryLanguage
        },
        {
          nameWithOwner: "polyglot/notes-only",
          url: "https://github.com/polyglot/notes-only",
          isPrivate: false,
          commits: 50,
          primaryLanguage: null, // excluded from language denominator
          languages: [],
        },
      ],
    });

    expect(recap.topLanguages.basis).toBe("active-repo-commit-weighted");
    expect(recap.topLanguages.disclaimer).toMatch(/not per-commit/i);
    expect(recap.topLanguages.items).toEqual([
      {
        name: "Python",
        color: "#3572a5",
        weightedCommits: 100,
        percentage: 50,
      },
      {
        name: "TypeScript",
        color: "#3178c6",
        weightedCommits: 75,
        percentage: 37.5,
      },
      {
        name: "CSS",
        color: "#563d7c",
        weightedCommits: 25,
        percentage: 12.5,
      },
    ]);
  });

  it("clamps invalid negative/NaN counts and ignores impossible dates", () => {
    const recap = computeRecap({
      username: "sanitized",
      name: null,
      year: 2026,
      hasAnyRestrictedContributions: false,
      days: [
        { date: "2026-02-29", count: 50 }, // impossible date in non-leap year
        { date: "2026-06-01", count: -10 },
        { date: "2026-06-02", count: Number.NaN },
        { date: "2026-06-03", count: 3 },
      ],
      activityCounts: {
        commits: -5,
        pullRequests: Number.NaN,
        issues: 2.9,
      },
    });

    expect(recap.highlights.totalContributions).toBe(3);
    expect(recap.funFacts.busiestDay).toEqual({
      date: "2026-06-03",
      contributions: 3,
    });
    expect(recap.activityMix.commits).toBe(0);
    expect(recap.activityMix.pullRequests).toBe(0);
    expect(recap.activityMix.issues).toBe(2);
  });

  it("reconciles private-history repos into commits, languages, and remaining restricted contributions without double-counting", () => {
    const recap = computeRecap({
      username: "private-dev",
      name: "Private Dev",
      year: 2026,
      hasAnyRestrictedContributions: true,
      days: [{ date: "2026-04-01", count: 500 }],
      activityCounts: {
        commits: 4,
        pullRequests: 1,
        issues: 0,
        reviews: 3,
        repositoriesCreated: 1,
        restrictedContributions: 495,
      },
      supplementalPrivateActivity: {
        pullRequests: 120,
        issues: 40,
        repositoriesCreated: 12,
      },
      repositories: [
        {
          nameWithOwner: "private-dev/public-repo",
          url: "https://github.com/private-dev/public-repo",
          isPrivate: false,
          commits: 4,
          primaryLanguage: { name: "TypeScript", color: "#3178c6" },
        },
        {
          nameWithOwner: "private-dev/secret-app",
          url: "https://github.com/private-dev/secret-app",
          isPrivate: true,
          commits: 300,
          primaryLanguage: { name: "Python", color: "#3572a5" },
          fromPrivateHistory: true,
        },
        {
          // Duplicate of already-counted repo must not be double-counted
          nameWithOwner: "private-dev/public-repo",
          url: "https://github.com/private-dev/public-repo",
          isPrivate: false,
          commits: 4,
          primaryLanguage: { name: "TypeScript", color: "#3178c6" },
          fromPrivateHistory: true,
        },
      ],
    });

    expect(recap.includesPrivateRepoHistory).toBe(true);
    expect(recap.activityMix).toEqual({
      commits: 304,
      pullRequests: 120,
      issues: 40,
      reviews: 3,
      repositoriesCreated: 13,
      // 495 - (300 + 119 + 40) = 36 (supplementalReposCreated is NOT subtracted)
      restrictedContributions: 36,
    });
    expect(recap.topRepos.items[0]).toMatchObject({
      nameWithOwner: "private-dev/secret-app",
      isPrivate: true,
      commits: 300,
    });
    expect(recap.topLanguages.items[0]?.name).toBe("Python");
  });
});
