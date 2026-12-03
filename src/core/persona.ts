import type {
  ActivityMix,
  DeveloperPersona,
  PersonaTrait,
  TopRepo,
  WeekdayActivity,
} from "./types";

export interface PersonaInputs {
  totalContributions: number;
  weekdayBreakdown: readonly WeekdayActivity[];
  activityMix: ActivityMix;
  topRepos: readonly TopRepo[];
  totalActiveRepos: number;
  totalTrackedRepoCommits: number;
}

const WEEKEND_WARRIOR_THRESHOLD = 0.35;
const RESTRICTED_MAJORITY_THRESHOLD = 0.5;
const REVIEWER_MIN_REVIEWS = 10;
const REVIEWER_SHARE_THRESHOLD = 0.25;
const REPO_HOPPER_MIN_REPOS = 5;
const REPO_HOPPER_MAX_TOP_SHARE = 0.4;
const DEEP_FOCUS_MIN_TOP_SHARE = 0.6;

function roundPercent(ratio: number): number {
  return Math.round(ratio * 1000) / 10;
}

function formatInteger(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Deterministic, evidence-backed Developer Persona classifier across three axes:
 * - Schedule: Weekend Warrior vs. Weekday Grinder
 * - Collaboration: Reviewer vs. Shipper
 * - Focus: Deep Focus vs. Repo Hopper (or Balanced Builder)
 *
 * Returns null for 0-contribution years rather than fabricating a label.
 */
export function computeDeveloperPersona(
  inputs: PersonaInputs,
): DeveloperPersona | null {
  if (inputs.totalContributions <= 0) {
    return null;
  }

  const sunday = inputs.weekdayBreakdown[0]?.contributions ?? 0;
  const saturday = inputs.weekdayBreakdown[6]?.contributions ?? 0;
  const weekendTotal = sunday + saturday;
  const weekendShare = weekendTotal / inputs.totalContributions;
  const isWeekendWarrior = weekendShare >= WEEKEND_WARRIOR_THRESHOLD;

  const scheduleTrait: PersonaTrait = isWeekendWarrior
    ? {
        axis: "schedule",
        label: "Weekend Warrior",
        evidence: `${roundPercent(weekendShare)}% of contributions landed on Saturday & Sunday`,
      }
    : {
        axis: "schedule",
        label: "Weekday Grinder",
        evidence: `${roundPercent(1 - weekendShare)}% of contributions landed Monday–Friday`,
      };

  const { commits, pullRequests, issues, reviews, restrictedContributions } =
    inputs.activityMix;
  const restrictedShare =
    inputs.totalContributions > 0
      ? restrictedContributions / inputs.totalContributions
      : 0;

  if (
    restrictedContributions > 0 &&
    restrictedShare >= RESTRICTED_MAJORITY_THRESHOLD
  ) {
    const privateTraits: PersonaTrait[] = [
      scheduleTrait,
      {
        axis: "collaboration",
        label: "Private Builder",
        evidence: `${formatInteger(restrictedContributions)} of ${formatInteger(inputs.totalContributions)} contributions (${roundPercent(restrictedShare)}%) were in private/restricted repos not broken down by type`,
      },
      {
        axis: "focus",
        label: "Stealth Mode",
        evidence: `Repository breakdown covers ${formatInteger(inputs.totalTrackedRepoCommits)} visible commits; ${formatInteger(restrictedContributions)} private contributions are aggregated`,
      },
    ];

    if (isWeekendWarrior) {
      return {
        id: "stealth-weekend-builder",
        title: "Stealth Weekend Builder",
        tagline:
          "Most of your weekend building happened behind closed doors in private repos.",
        traits: privateTraits,
      };
    }

    return {
      id: "stealth-weekday-builder",
      title: "Stealth Weekday Builder",
      tagline:
        "Consistent Monday-to-Friday output, mostly inside private repositories.",
      traits: privateTraits,
    };
  }

  const collabTotal = commits + pullRequests + issues + reviews;
  const isReviewer =
    collabTotal > 0 &&
    reviews >= REVIEWER_MIN_REVIEWS &&
    (reviews > pullRequests || reviews / collabTotal >= REVIEWER_SHARE_THRESHOLD);

  const collaborationTrait: PersonaTrait = isReviewer
    ? {
        axis: "collaboration",
        label: "Reviewer",
        evidence: `${formatInteger(reviews)} pull request reviews alongside ${formatInteger(pullRequests)} PRs and ${formatInteger(commits)} commits`,
      }
    : {
        axis: "collaboration",
        label: "Shipper",
        evidence: `${formatInteger(commits)} commits and ${formatInteger(pullRequests)} PRs shipped (${formatInteger(reviews)} reviews)`,
      };

  const traits: PersonaTrait[] = [scheduleTrait, collaborationTrait];

  let focusKind: "deep-focus" | "repo-hopper" | "balanced" | "none" = "none";
  if (inputs.totalActiveRepos > 0 && inputs.totalTrackedRepoCommits > 0) {
    const primaryRepo = inputs.topRepos[0];
    const topRepoShare = primaryRepo
      ? primaryRepo.commits / inputs.totalTrackedRepoCommits
      : 0;

    if (
      inputs.totalActiveRepos >= REPO_HOPPER_MIN_REPOS &&
      topRepoShare < REPO_HOPPER_MAX_TOP_SHARE
    ) {
      focusKind = "repo-hopper";
      traits.push({
        axis: "focus",
        label: "Repo Hopper",
        evidence: `Spread commits across ${formatInteger(inputs.totalActiveRepos)} repos (top repo is ${roundPercent(topRepoShare)}%)`,
      });
    } else if (
      inputs.totalActiveRepos <= 2 ||
      topRepoShare >= DEEP_FOCUS_MIN_TOP_SHARE
    ) {
      focusKind = "deep-focus";
      traits.push({
        axis: "focus",
        label: "Deep Focus",
        evidence: primaryRepo
          ? `${roundPercent(topRepoShare)}% of tracked commits went into ${primaryRepo.nameWithOwner}`
          : `Focused across ${formatInteger(inputs.totalActiveRepos)} repositories`,
      });
    } else {
      focusKind = "balanced";
      traits.push({
        axis: "focus",
        label: "Balanced Builder",
        evidence: `Active across ${formatInteger(inputs.totalActiveRepos)} repos (top repo is ${roundPercent(topRepoShare)}%)`,
      });
    }
  }

  if (isWeekendWarrior && focusKind === "deep-focus") {
    return {
      id: "weekend-craftsperson",
      title: "Weekend Craftsperson",
      tagline: "You reserve weekends for deep, sustained building on your flagship work.",
      traits,
    };
  }

  if (isWeekendWarrior && focusKind === "repo-hopper") {
    return {
      id: "weekend-explorer",
      title: "Weekend Explorer",
      tagline: "Your weekends fuel curiosity across a wide mix of repositories.",
      traits,
    };
  }

  if (isWeekendWarrior) {
    return {
      id: "weekend-warrior",
      title: "Weekend Warrior",
      tagline: "When the workweek winds down, your GitHub graph lights up.",
      traits,
    };
  }

  if (isReviewer && focusKind === "deep-focus") {
    return {
      id: "core-maintainer",
      title: "Core Maintainer",
      tagline: "Focused ownership paired with heavy code review keeps quality high.",
      traits,
    };
  }

  if (isReviewer) {
    return {
      id: "review-champion",
      title: "Review Champion",
      tagline: "You multiply your team's velocity through consistent pull request reviews.",
      traits,
    };
  }

  if (focusKind === "repo-hopper") {
    return {
      id: "repo-hopper",
      title: "Polyglot Repo Hopper",
      tagline: "You roam across projects, shipping commits wherever they're needed most.",
      traits,
    };
  }

  if (focusKind === "deep-focus") {
    return {
      id: "deep-focus-shipper",
      title: "Deep-Focus Shipper",
      tagline: "Consistent weekday momentum concentrated on a primary codebase.",
      traits,
    };
  }

  return {
    id: "weekday-shipper",
    title: "Weekday Shipper",
    tagline: "Steady Monday-to-Friday output with a healthy balance across projects.",
    traits,
  };
}
