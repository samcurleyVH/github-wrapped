export interface ContributionDay {
  /** UTC calendar date in YYYY-MM-DD format. */
  date: string;
  /** Non-negative contribution count for this date. */
  count: number;
}

export interface ContributionSnapshot {
  username: string;
  name: string | null;
  year: number;
  hasAnyRestrictedContributions: boolean;
  days: readonly ContributionDay[];
}

export interface LongestStreak {
  days: number;
  startDate: string | null;
  endDate: string | null;
}

export interface BusiestMonth {
  /** 1-based month number (1 = January, 12 = December). */
  month: number;
  label: string;
  contributions: number;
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
  highlights: {
    totalContributions: number;
    longestStreak: LongestStreak;
    busiestMonth: BusiestMonth | null;
  };
  funFacts: {
    busiestDay: BusiestDay | null;
  };
}
