import type { PublicBaselineComparison, PublicRepoBaseline } from "./types";

function sanitizeNonNegativeInt(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) {
    return 0;
  }
  return Math.floor(raw);
}

function formatInteger(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Computes honest, apples-to-apples commit comparisons against famous public repositories
 * for the same calendar year, with strict zero-division guards.
 */
export function computePublicComparisons(
  userCommits: number,
  baselines: readonly PublicRepoBaseline[],
  year: number,
  restrictedContributions = 0,
): PublicBaselineComparison[] {
  const safeUserCommits = sanitizeNonNegativeInt(userCommits);
  const safeRestricted = sanitizeNonNegativeInt(restrictedContributions);
  const commitNoun = safeRestricted > 0 ? "visible commits" : "commits";
  const restrictedSuffix =
    safeRestricted > 0
      ? ` (excludes ${formatInteger(safeRestricted)} restricted private contributions)`
      : "";

  return baselines
    .filter((baseline) => baseline.nameWithOwner.trim().length > 0)
    .map((baseline) => {
      const repoCommits = sanitizeNonNegativeInt(baseline.commitsInYear);
      const stargazerCount = sanitizeNonNegativeInt(baseline.stargazerCount);

      if (repoCommits <= 0) {
        return {
          nameWithOwner: baseline.nameWithOwner,
          url: baseline.url,
          stargazerCount,
          repoCommits: 0,
          userCommits: safeUserCommits,
          ratio: null,
          percentageOfRepo: null,
          summary: `${baseline.nameWithOwner} had no recorded default-branch commits in ${year}.`,
        };
      }

      const rawRatio = safeUserCommits / repoCommits;
      const ratio = roundTo(rawRatio, 3);
      const percentageOfRepo = roundTo(rawRatio * 100, 1);

      let summary: string;
      if (safeUserCommits === 0) {
        summary = `0 ${commitNoun} compared to ${formatInteger(repoCommits)} default-branch commits on ${baseline.nameWithOwner} in ${year}${restrictedSuffix}.`;
      } else if (rawRatio >= 1) {
        summary = `Your ${formatInteger(safeUserCommits)} ${commitNoun} equal ${roundTo(rawRatio, 1)}x ${baseline.nameWithOwner}'s ${formatInteger(repoCommits)} default-branch commits in ${year}${restrictedSuffix}.`;
      } else {
        summary = `Your ${formatInteger(safeUserCommits)} ${commitNoun} equal ${percentageOfRepo}% of ${baseline.nameWithOwner}'s ${formatInteger(repoCommits)} default-branch commits in ${year}${restrictedSuffix}.`;
      }

      return {
        nameWithOwner: baseline.nameWithOwner,
        url: baseline.url,
        stargazerCount,
        repoCommits,
        userCommits: safeUserCommits,
        ratio,
        percentageOfRepo,
        summary,
      };
    });
}
