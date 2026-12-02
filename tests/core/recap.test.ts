import { describe, expect, it } from "vitest";

import {
  computeRecap,
  isLeapYear,
  parseUtcDate,
  type ContributionDay,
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
});

describe("computeRecap", () => {
  it("computes 3 highlights and 1 fun fact for a typical year", () => {
    const recap = computeRecap({
      username: "octocat",
      name: "The Octocat",
      year: 2026,
      hasAnyRestrictedContributions: false,
      days: [
        { date: "2026-01-05", count: 2 },
        { date: "2026-01-06", count: 3 },
        { date: "2026-01-07", count: 0 },
        { date: "2026-04-10", count: 4 },
        { date: "2026-04-11", count: 12 },
        { date: "2026-04-12", count: 1 },
        { date: "2026-04-13", count: 5 },
        { date: "2026-09-01", count: 8 },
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
    expect(emptyRecap.funFacts.busiestDay).toBeNull();

    const allZeroRecap = computeRecap({
      username: "quiet-dev",
      name: null,
      year: 2026,
      hasAnyRestrictedContributions: false,
      days: buildFullYearDays(2026, () => 0),
    });

    expect(allZeroRecap.highlights.totalContributions).toBe(0);
    expect(allZeroRecap.highlights.longestStreak).toEqual({
      days: 0,
      startDate: null,
      endDate: null,
    });
    expect(allZeroRecap.highlights.busiestMonth).toBeNull();
    expect(allZeroRecap.funFacts.busiestDay).toBeNull();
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

  it("handles leap year streaks across Feb 29 and full 366-day years", () => {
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
    expect(febStreak.highlights.busiestMonth).toEqual({
      month: 2,
      label: "February",
      contributions: 3,
    });

    const fullLeapYear = computeRecap({
      username: "everyday",
      name: null,
      year: 2024,
      hasAnyRestrictedContributions: false,
      days: buildFullYearDays(2024, () => 1),
    });

    expect(fullLeapYear.highlights.totalContributions).toBe(366);
    expect(fullLeapYear.highlights.longestStreak).toEqual({
      days: 366,
      startDate: "2024-01-01",
      endDate: "2024-12-31",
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

  it("breaks ties deterministically by earliest streak, month, and day", () => {
    const recap = computeRecap({
      username: "tie-breaker",
      name: null,
      year: 2026,
      hasAnyRestrictedContributions: false,
      days: [
        // Out of chronological order on purpose
        { date: "2026-08-11", count: 5 },
        { date: "2026-08-10", count: 5 },
        { date: "2026-03-02", count: 5 },
        { date: "2026-03-01", count: 5 },
      ],
    });

    expect(recap.highlights.totalContributions).toBe(20);
    expect(recap.highlights.longestStreak).toEqual({
      days: 2,
      startDate: "2026-03-01",
      endDate: "2026-03-02",
    });
    expect(recap.highlights.busiestMonth).toEqual({
      month: 3,
      label: "March",
      contributions: 10,
    });
    expect(recap.funFacts.busiestDay).toEqual({
      date: "2026-03-01",
      contributions: 5,
    });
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
    });

    expect(recap.highlights.totalContributions).toBe(3);
    expect(recap.funFacts.busiestDay).toEqual({
      date: "2026-06-03",
      contributions: 3,
    });
  });
});
