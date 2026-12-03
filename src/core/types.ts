export interface ContributionDay {
  /** UTC calendar date in YYYY-MM-DD format. */
  date: string;
  /** Non-negative contribution count for this date. */
  count: number;
}

export interface RepoLanguage {
  name: string;
  color: string | null;
}

export interface LanguageSize extends RepoLanguage {
  /** Repo-level byte size reported by GitHub (metadata, not per-commit diff). */
  size: number;
}

export interface RepoContribution {
  nameWithOwner: string;
  url: string;
  isPrivate: boolean;
  commits: number;
  primaryLanguage: RepoLanguage | null;
  languages?: readonly LanguageSize[];
  /** True when commit count was resolved from default-branch history on a private repo via Fine-Grained PAT fallback. */
  fromPrivateHistory?: boolean;
}

export interface ActivityCounts {
  commits: number;
  pullRequests: number;
  issues: number;
  reviews: number;
  repositoriesCreated: number;
  restrictedContributions: number;
}

export interface PublicRepoBaseline {
  nameWithOwner: string;
  url: string;
  stargazerCount: number;
  commitsInYear: number;
}

export interface SupplementalPrivateActivity {
  pullRequests?: number;
  reviews?: number;
  issues?: number;
  repositoriesCreated?: number;
}

export interface ContributionSnapshot {
  username: string;
  name: string | null;
  year: number;
  hasAnyRestrictedContributions: boolean;
  days: readonly ContributionDay[];
  /** Optional UTC YYYY-MM-DD cutoff for in-progress years so future days are not treated as breaks. */
  asOfDate?: string | null;
  /** Activity totals from GitHub ContributionsCollection. */
  activityCounts?: Partial<ActivityCounts>;
  /** Supplemental metadata counts resolved when Fine-Grained PAT keeps contributionsCollection restricted. */
  supplementalPrivateActivity?: SupplementalPrivateActivity;
  /** Active repositories with commit contributions in the requested year. */
  repositories?: readonly RepoContribution[];
  /** Famous public repository baselines fetched for the same year. */
  publicBaselines?: readonly PublicRepoBaseline[];
  /** Optional non-fatal notices (e.g. classic PAT preference or unavailable baselines). */
  warnings?: readonly string[];
}

export interface LongestStreak {
  days: number;
  startDate: string | null;
  endDate: string | null;
}

export interface LongestBreak {
  days: number;
  startDate: string | null;
  endDate: string | null;
}

export interface ActiveDaysSummary {
  activeDays: number;
  totalDays: number;
  /** Percentage of days in window with >= 1 contribution, rounded to 1 decimal. */
  percentage: number;
  /** True when capped by asOfDate inside an in-progress year. */
  isYearToDate: boolean;
}

export interface BusiestMonth {
  /** 1-based month number (1 = January, 12 = December). */
  month: number;
  label: string;
  contributions: number;
}

export interface WeekdayActivity {
  /** 0 = Sunday .. 6 = Saturday (UTC). */
  weekday: number;
  label: string;
  contributions: number;
}

export interface TopRepo {
  nameWithOwner: string;
  url: string;
  isPrivate: boolean;
  commits: number;
  primaryLanguage: RepoLanguage | null;
}

export interface TopLanguage {
  name: string;
  color: string | null;
  /** Commit-weighted score across active repositories (rounded to 1 decimal). */
  weightedCommits: number;
  /** Share of weighted commits across repos with language metadata (0..100, rounded to 1 decimal). */
  percentage: number;
}

export interface TopLanguagesSummary {
  basis: "active-repo-commit-weighted";
  disclaimer: string;
  items: TopLanguage[];
}

export type ActivityMix = ActivityCounts;

export type PersonaAxisId = "schedule" | "collaboration" | "focus";

export interface PersonaTrait {
  axis: PersonaAxisId;
  label: string;
  evidence: string;
}

export interface DeveloperPersona {
  id: string;
  title: string;
  tagline: string;
  traits: PersonaTrait[];
}

export interface PublicBaselineComparison {
  nameWithOwner: string;
  url: string;
  stargazerCount: number;
  repoCommits: number;
  userCommits: number;
  /** userCommits / repoCommits rounded to 3 decimals, or null when repoCommits <= 0. */
  ratio: number | null;
  /** Percentage of repoCommits (rounded to 1 decimal), or null when repoCommits <= 0. */
  percentageOfRepo: number | null;
  summary: string;
}

export interface BusiestDay {
  date: string;
  contributions: number;
}

export interface Recap {
  username: string;
  name: string | null;
  year: number;
  hasAnyRestrictedContributions: boolean;
  includesPrivateRepoHistory: boolean;
  highlights: {
    totalContributions: number;
    longestStreak: LongestStreak;
    busiestMonth: BusiestMonth | null;
    activeDays: ActiveDaysSummary;
  };
  rhythm: {
    longestBreak: LongestBreak | null;
    busiestWeekday: WeekdayActivity | null;
    weekdayBreakdown: WeekdayActivity[];
  };
  topRepos: {
    items: TopRepo[];
    totalActiveRepos: number;
    cappedAtMaxRepositories: boolean;
  };
  topLanguages: TopLanguagesSummary;
  activityMix: ActivityMix;
  persona: DeveloperPersona | null;
  comparisons: PublicBaselineComparison[];
  funFacts: {
    busiestDay: BusiestDay | null;
  };
  warnings: string[];
}
