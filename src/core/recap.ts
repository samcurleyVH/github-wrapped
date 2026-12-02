import { MONTH_NAMES, parseUtcDate, type ParsedUtcDate } from "./dates";
import type {
  BusiestDay,
  BusiestMonth,
  ContributionSnapshot,
  LongestStreak,
  Recap,
} from "./types";

interface NormalizedDay {
  parsed: ParsedUtcDate;
  count: number;
}

function normalizeCount(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) {
    return 0;
  }
  return Math.floor(raw);
}

/**
 * Pure computation of v1 vertical-slice GitHub Recap statistics:
 * 3 highlights (total contributions, longest streak, busiest month) + 1 fun fact (busiest single day).
 *
 * Tie-breaking rule: deterministic earliest-wins across streaks, months, and days.
 * Adjacent-year dates (e.g. calendar week overlap around Dec 31 / Jan 1) are excluded.
 */
export function computeRecap(snapshot: ContributionSnapshot): Recap {
  const byDate = new Map<string, NormalizedDay>();

  for (const entry of snapshot.days) {
    const parsed = parseUtcDate(entry.date);
    if (!parsed || parsed.year !== snapshot.year) {
      continue;
    }

    const count = normalizeCount(entry.count);
    const existing = byDate.get(parsed.date);
    if (!existing || count > existing.count) {
      byDate.set(parsed.date, { parsed, count });
    }
  }

  const sortedDays = Array.from(byDate.values()).sort(
    (a, b) => a.parsed.dayNumber - b.parsed.dayNumber,
  );

  let totalContributions = 0;
  const monthTotals = new Array<number>(12).fill(0);

  let bestStreakDays = 0;
  let bestStreakStart: string | null = null;
  let bestStreakEnd: string | null = null;

  let currentStreakDays = 0;
  let currentStreakStart: string | null = null;
  let prevActiveDayNumber: number | null = null;

  let busiestDay: BusiestDay | null = null;

  for (const { parsed, count } of sortedDays) {
    totalContributions += count;
    monthTotals[parsed.month - 1] += count;

    if (count > 0) {
      if (
        prevActiveDayNumber !== null &&
        parsed.dayNumber === prevActiveDayNumber + 1
      ) {
        currentStreakDays += 1;
      } else {
        currentStreakDays = 1;
        currentStreakStart = parsed.date;
      }
      prevActiveDayNumber = parsed.dayNumber;

      if (currentStreakDays > bestStreakDays) {
        bestStreakDays = currentStreakDays;
        bestStreakStart = currentStreakStart;
        bestStreakEnd = parsed.date;
      }

      if (busiestDay === null || count > busiestDay.contributions) {
        busiestDay = {
          date: parsed.date,
          contributions: count,
        };
      }
    } else {
      currentStreakDays = 0;
      currentStreakStart = null;
      prevActiveDayNumber = null;
    }
  }

  let busiestMonth: BusiestMonth | null = null;
  for (let index = 0; index < monthTotals.length; index += 1) {
    const monthTotal = monthTotals[index];
    if (
      monthTotal > 0 &&
      (busiestMonth === null || monthTotal > busiestMonth.contributions)
    ) {
      busiestMonth = {
        month: index + 1,
        label: MONTH_NAMES[index],
        contributions: monthTotal,
      };
    }
  }

  const longestStreak: LongestStreak = {
    days: bestStreakDays,
    startDate: bestStreakStart,
    endDate: bestStreakEnd,
  };

  return {
    username: snapshot.username,
    name: snapshot.name,
    year: snapshot.year,
    hasAnyRestrictedContributions: snapshot.hasAnyRestrictedContributions,
    highlights: {
      totalContributions,
      longestStreak,
      busiestMonth,
    },
    funFacts: {
      busiestDay,
    },
  };
}
