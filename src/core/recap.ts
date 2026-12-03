import { computePublicComparisons } from "./comparisons";
import {
  dayOfWeekUtc,
  formatDayNumberUtc,
  MONTH_NAMES,
  parseUtcDate,
  WEEKDAY_NAMES,
  type ParsedUtcDate,
} from "./dates";
import { computeDeveloperPersona } from "./persona";
import type {
  ActiveDaysSummary,
  ActivityMix,
  BusiestDay,
  BusiestMonth,
  ContributionSnapshot,
  LongestBreak,
  LongestStreak,
  Recap,
  RepoContribution,
  RepoLanguage,
  TopLanguage,
  TopRepo,
  WeekdayActivity,
} from "./types";

const TOP_REPOS_LIMIT = 5;
const TOP_LANGUAGES_LIMIT = 5;
const GITHUB_MAX_REPOSITORIES_CAP = 100;
const LANGUAGE_DISCLAIMER =
  "Estimated from active repository language metadata weighted by commits — not per-commit file diffs.";

interface NormalizedDay {
  parsed: ParsedUtcDate;
  count: number;
}

interface NormalizedRepo {
  nameWithOwner: string;
  url: string;
  isPrivate: boolean;
  commits: number;
  primaryLanguage: RepoLanguage | null;
  languages: Array<{ name: string; color: string | null; size: number }>;
  fromPrivateHistory: boolean;
}

function normalizeCount(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw) || raw <= 0) {
    return 0;
  }
  return Math.floor(raw);
}

function roundTo1(value: number): number {
  return Math.round(value * 10) / 10;
}

function normalizeRepos(
  repositories: readonly RepoContribution[] | undefined,
): NormalizedRepo[] {
  if (!repositories || repositories.length === 0) {
    return [];
  }

  const byKey = new Map<string, NormalizedRepo>();

  for (const repo of repositories) {
    const nameWithOwner = repo.nameWithOwner.trim();
    const commits = normalizeCount(repo.commits);
    if (!nameWithOwner || commits <= 0) {
      continue;
    }

    const key = nameWithOwner.toLowerCase();
    const primaryLanguage =
      repo.primaryLanguage && repo.primaryLanguage.name.trim().length > 0
        ? {
            name: repo.primaryLanguage.name.trim(),
            color: repo.primaryLanguage.color ?? null,
          }
        : null;

    const validLanguages = (repo.languages ?? [])
      .map((lang) => ({
        name: lang.name.trim(),
        color: lang.color ?? null,
        size: Number.isFinite(lang.size) && lang.size > 0 ? lang.size : 0,
      }))
      .filter((lang) => lang.name.length > 0 && lang.size > 0);

    const existing = byKey.get(key);
    if (existing) {
      // Never double-count a repo already reported by commitContributionsByRepository.
      if (!repo.fromPrivateHistory) {
        existing.commits += commits;
        if (!existing.primaryLanguage && primaryLanguage) {
          existing.primaryLanguage = primaryLanguage;
        }
        if (existing.languages.length === 0 && validLanguages.length > 0) {
          existing.languages = validLanguages;
        }
      }
    } else {
      byKey.set(key, {
        nameWithOwner,
        url: repo.url,
        isPrivate: Boolean(repo.isPrivate),
        commits,
        primaryLanguage,
        languages: validLanguages,
        fromPrivateHistory: Boolean(repo.fromPrivateHistory),
      });
    }
  }

  return Array.from(byKey.values()).sort(
    (a, b) =>
      b.commits - a.commits ||
      a.nameWithOwner.toLowerCase().localeCompare(b.nameWithOwner.toLowerCase()) ||
      a.nameWithOwner.localeCompare(b.nameWithOwner),
  );
}

function computeTopLanguages(repos: readonly NormalizedRepo[]): TopLanguage[] {
  const weights = new Map<
    string,
    { name: string; color: string | null; weightedCommits: number }
  >();

  let totalWeightedCommits = 0;

  for (const repo of repos) {
    if (repo.commits <= 0) {
      continue;
    }

    const totalLangSize = repo.languages.reduce(
      (sum, lang) => sum + lang.size,
      0,
    );

    if (totalLangSize > 0) {
      for (const lang of repo.languages) {
        const share = lang.size / totalLangSize;
        const addedWeight = repo.commits * share;
        const key = lang.name.toLowerCase();
        const existing = weights.get(key);
        if (existing) {
          existing.weightedCommits += addedWeight;
          if (!existing.color && lang.color) {
            existing.color = lang.color;
          }
        } else {
          weights.set(key, {
            name: lang.name,
            color: lang.color,
            weightedCommits: addedWeight,
          });
        }
        totalWeightedCommits += addedWeight;
      }
    } else if (repo.primaryLanguage) {
      const key = repo.primaryLanguage.name.toLowerCase();
      const existing = weights.get(key);
      if (existing) {
        existing.weightedCommits += repo.commits;
        if (!existing.color && repo.primaryLanguage.color) {
          existing.color = repo.primaryLanguage.color;
        }
      } else {
        weights.set(key, {
          name: repo.primaryLanguage.name,
          color: repo.primaryLanguage.color,
          weightedCommits: repo.commits,
        });
      }
      totalWeightedCommits += repo.commits;
    }
  }

  if (totalWeightedCommits <= 0) {
    return [];
  }

  return Array.from(weights.values())
    .sort(
      (a, b) =>
        b.weightedCommits - a.weightedCommits ||
        a.name.toLowerCase().localeCompare(b.name.toLowerCase()) ||
        a.name.localeCompare(b.name),
    )
    .slice(0, TOP_LANGUAGES_LIMIT)
    .map((entry) => ({
      name: entry.name,
      color: entry.color,
      weightedCommits: roundTo1(entry.weightedCommits),
      percentage: roundTo1((entry.weightedCommits / totalWeightedCommits) * 100),
    }));
}

/**
 * Pure computation of full v1 GitHub Recap statistics:
 * - Highlights: total contributions, longest streak, busiest month, active days
 * - Rhythm: longest break, busiest weekday & 7-day breakdown
 * - Top repos & commit-weighted active-repo languages
 * - Activity mix & deterministic developer persona
 * - Public baseline comparisons & busiest single day fun fact
 *
 * Tie-breaking rule: deterministic earliest-wins for dates/months/weekdays,
 * alphabetical ascending for repo/language ties.
 * Adjacent-year dates (calendar week overlap around Dec 31 / Jan 1) are excluded.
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

  const byDayNumber = new Map<number, number>();
  let totalContributions = 0;
  let activeDayCount = 0;
  let lastActiveDayNumber: number | null = null;
  const monthTotals = new Array<number>(12).fill(0);
  const weekdayTotals = new Array<number>(7).fill(0);

  let bestStreakDays = 0;
  let bestStreakStart: string | null = null;
  let bestStreakEnd: string | null = null;

  let currentStreakDays = 0;
  let currentStreakStart: string | null = null;
  let prevActiveDayNumber: number | null = null;

  let busiestDay: BusiestDay | null = null;

  for (const { parsed, count } of sortedDays) {
    byDayNumber.set(parsed.dayNumber, count);
    totalContributions += count;
    monthTotals[parsed.month - 1] += count;
    weekdayTotals[dayOfWeekUtc(parsed.dayNumber)] += count;

    if (count > 0) {
      activeDayCount += 1;
      lastActiveDayNumber = parsed.dayNumber;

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

  // Calendar window: Jan 1 .. Dec 31 (or capped to asOfDate for in-progress years).
  const yearStart = parseUtcDate(`${snapshot.year}-01-01`);
  const yearEnd = parseUtcDate(`${snapshot.year}-12-31`);
  const parsedAsOf = snapshot.asOfDate ? parseUtcDate(snapshot.asOfDate) : null;

  let windowStartDay = yearStart ? yearStart.dayNumber : 0;
  let windowEndDay = yearEnd ? yearEnd.dayNumber : 0;
  let isYearToDate = false;

  if (
    parsedAsOf &&
    parsedAsOf.year === snapshot.year &&
    parsedAsOf.dayNumber < windowEndDay
  ) {
    windowEndDay = parsedAsOf.dayNumber;
    isYearToDate = true;
    // Guard against timezone/clock skew if activity exists after asOfDate.
    if (lastActiveDayNumber !== null && lastActiveDayNumber > windowEndDay) {
      windowEndDay = lastActiveDayNumber;
    }
  }

  if (windowEndDay < windowStartDay) {
    windowStartDay = windowEndDay;
  }

  const totalCalendarDays = yearStart && yearEnd
    ? windowEndDay - windowStartDay + 1
    : 0;

  const activeDays: ActiveDaysSummary = {
    activeDays: activeDayCount,
    totalDays: totalCalendarDays,
    percentage:
      totalCalendarDays > 0
        ? roundTo1((activeDayCount / totalCalendarDays) * 100)
        : 0,
    isYearToDate,
  };

  let longestBreak: LongestBreak | null = null;
  if (totalContributions > 0 && yearStart && yearEnd) {
    let bestBreakDays = 0;
    let bestBreakStartDay: number | null = null;
    let bestBreakEndDay: number | null = null;

    let currentBreakDays = 0;
    let currentBreakStartDay: number | null = null;

    for (let dayNum = windowStartDay; dayNum <= windowEndDay; dayNum += 1) {
      const count = byDayNumber.get(dayNum) ?? 0;
      if (count === 0) {
        if (currentBreakDays === 0) {
          currentBreakStartDay = dayNum;
        }
        currentBreakDays += 1;

        if (currentBreakDays > bestBreakDays) {
          bestBreakDays = currentBreakDays;
          bestBreakStartDay = currentBreakStartDay;
          bestBreakEndDay = dayNum;
        }
      } else {
        currentBreakDays = 0;
        currentBreakStartDay = null;
      }
    }

    longestBreak =
      bestBreakDays > 0 &&
      bestBreakStartDay !== null &&
      bestBreakEndDay !== null
        ? {
            days: bestBreakDays,
            startDate: formatDayNumberUtc(bestBreakStartDay),
            endDate: formatDayNumberUtc(bestBreakEndDay),
          }
        : {
            days: 0,
            startDate: null,
            endDate: null,
          };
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

  const weekdayBreakdown: WeekdayActivity[] = WEEKDAY_NAMES.map(
    (label, weekday) => ({
      weekday,
      label,
      contributions: weekdayTotals[weekday],
    }),
  );

  let busiestWeekday: WeekdayActivity | null = null;
  for (const entry of weekdayBreakdown) {
    if (
      entry.contributions > 0 &&
      (busiestWeekday === null ||
        entry.contributions > busiestWeekday.contributions)
    ) {
      busiestWeekday = entry;
    }
  }

  const normalizedRepos = normalizeRepos(snapshot.repositories);
  const totalTrackedRepoCommits = normalizedRepos.reduce(
    (sum, repo) => sum + repo.commits,
    0,
  );
  const topRepoItems: TopRepo[] = normalizedRepos
    .slice(0, TOP_REPOS_LIMIT)
    .map((repo) => ({
      nameWithOwner: repo.nameWithOwner,
      url: repo.url,
      isPrivate: repo.isPrivate,
      commits: repo.commits,
      primaryLanguage: repo.primaryLanguage,
    }));

  const topLanguages = computeTopLanguages(normalizedRepos);

  const privateHistoryCommits = normalizedRepos.reduce(
    (sum, repo) => (repo.fromPrivateHistory ? sum + repo.commits : sum),
    0,
  );
  const rawCommits = normalizeCount(snapshot.activityCounts?.commits);
  const rawPullRequests = normalizeCount(snapshot.activityCounts?.pullRequests);
  const rawIssues = normalizeCount(snapshot.activityCounts?.issues);
  const rawReviews = normalizeCount(snapshot.activityCounts?.reviews);
  const rawReposCreated = normalizeCount(
    snapshot.activityCounts?.repositoriesCreated,
  );
  const rawRestricted = normalizeCount(
    snapshot.activityCounts?.restrictedContributions,
  );

  const supplementalPRs = normalizeCount(
    snapshot.supplementalPrivateActivity?.pullRequests,
  );
  const supplementalReviews = normalizeCount(
    snapshot.supplementalPrivateActivity?.reviews,
  );
  const supplementalIssues = normalizeCount(
    snapshot.supplementalPrivateActivity?.issues,
  );
  const supplementalReposCreated = normalizeCount(
    snapshot.supplementalPrivateActivity?.repositoriesCreated,
  );

  // Search totals include both public & private items, so use Math.max to avoid double-counting.
  // Private repos created is strictly privacy: PRIVATE, so it adds cleanly to public repos created.
  const pullRequests = Math.max(rawPullRequests, supplementalPRs);
  const reviews = Math.max(rawReviews, supplementalReviews);
  const issues = Math.max(rawIssues, supplementalIssues);
  const repositoriesCreated = rawReposCreated + supplementalReposCreated;

  const resolvedRestrictedDelta =
    privateHistoryCommits +
    (pullRequests - rawPullRequests) +
    (reviews - rawReviews) +
    (issues - rawIssues) +
    supplementalReposCreated;

  const activityMix: ActivityMix = {
    commits: rawCommits + privateHistoryCommits,
    pullRequests,
    issues,
    reviews,
    repositoriesCreated,
    restrictedContributions: Math.max(
      0,
      rawRestricted - resolvedRestrictedDelta,
    ),
  };

  const persona = computeDeveloperPersona({
    totalContributions,
    weekdayBreakdown,
    activityMix,
    topRepos: topRepoItems,
    totalActiveRepos: normalizedRepos.length,
    totalTrackedRepoCommits,
  });

  const comparisons = computePublicComparisons(
    activityMix.commits,
    snapshot.publicBaselines ?? [],
    snapshot.year,
    activityMix.restrictedContributions,
  );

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
    includesPrivateRepoHistory: privateHistoryCommits > 0,
    highlights: {
      totalContributions,
      longestStreak,
      busiestMonth,
      activeDays,
    },
    rhythm: {
      longestBreak,
      busiestWeekday,
      weekdayBreakdown,
    },
    topRepos: {
      items: topRepoItems,
      totalActiveRepos: normalizedRepos.length,
      cappedAtMaxRepositories:
        normalizedRepos.length >= GITHUB_MAX_REPOSITORIES_CAP,
    },
    topLanguages: {
      basis: "active-repo-commit-weighted",
      disclaimer: LANGUAGE_DISCLAIMER,
      items: topLanguages,
    },
    activityMix,
    persona,
    comparisons,
    funFacts: {
      busiestDay,
    },
    warnings: snapshot.warnings ? [...snapshot.warnings] : [],
  };
}
