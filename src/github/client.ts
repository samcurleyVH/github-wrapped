import "server-only";

import type { ContributionDay, ContributionSnapshot } from "@/core";

import { GitHubApiError } from "./errors";
import { CONTRIBUTION_CALENDAR_QUERY } from "./queries";
import { inspectTokenScopes } from "./scope-guard";

const GITHUB_GRAPHQL_ENDPOINT = "https://api.github.com/graphql";

interface GraphQLContributionDay {
  date: string;
  contributionCount: number;
}

interface GraphQLContributionWeek {
  contributionDays: GraphQLContributionDay[];
}

interface GraphQLCalendarResponse {
  data?: {
    user: {
      login: string;
      name: string | null;
      contributionsCollection: {
        hasAnyRestrictedContributions: boolean;
        contributionCalendar: {
          weeks: GraphQLContributionWeek[];
        };
      };
    } | null;
  };
  errors?: Array<{
    type?: string;
    message?: string;
  }>;
  message?: string;
}

export interface FetchContributionSnapshotParams {
  username: string;
  year: number;
  /** Optional token override for testing; defaults to process.env.GITHUB_TOKEN. */
  token?: string;
  /** Optional fetch implementation for testing; defaults to global fetch. */
  fetchImpl?: typeof fetch;
}

function parseRateLimitReset(headerValue: string | null): string | undefined {
  if (!headerValue) {
    return undefined;
  }
  const epochSeconds = Number(headerValue);
  if (!Number.isFinite(epochSeconds) || epochSeconds <= 0) {
    return undefined;
  }
  return new Date(epochSeconds * 1000).toISOString();
}

export async function fetchContributionSnapshot(
  params: FetchContributionSnapshotParams,
): Promise<ContributionSnapshot> {
  const token = (params.token ?? process.env.GITHUB_TOKEN ?? "").trim();
  if (!token) {
    throw new GitHubApiError(
      "MISSING_TOKEN",
      401,
      "GITHUB_TOKEN is not configured. Copy .env.example to .env.local and add a Fine-Grained PAT with Metadata: Read-only.",
    );
  }

  const from = `${params.year}-01-01T00:00:00Z`;
  const to = `${params.year}-12-31T23:59:59Z`;
  const fetchFn = params.fetchImpl ?? fetch;

  let response: Response;
  try {
    response = await fetchFn(GITHUB_GRAPHQL_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/vnd.github+json",
        "User-Agent": "github-recap-local",
      },
      body: JSON.stringify({
        query: CONTRIBUTION_CALENDAR_QUERY,
        variables: {
          login: params.username,
          from,
          to,
        },
      }),
      cache: "no-store",
    });
  } catch {
    throw new GitHubApiError(
      "UPSTREAM_ERROR",
      502,
      "Failed to reach the GitHub GraphQL API. Check your network connection and try again.",
    );
  }

  const scopeCheck = inspectTokenScopes(response.headers.get("x-oauth-scopes"));
  if (!scopeCheck.ok) {
    throw new GitHubApiError("OVER_SCOPED_TOKEN", 403, scopeCheck.message, {
      disallowedScopes: scopeCheck.disallowedScopes,
    });
  }

  const rateLimitRemaining = response.headers.get("x-ratelimit-remaining");
  const rateLimitResetAt = parseRateLimitReset(
    response.headers.get("x-ratelimit-reset"),
  );

  if (response.status === 401) {
    throw new GitHubApiError(
      "UNAUTHORIZED",
      401,
      "GitHub rejected GITHUB_TOKEN. Verify your Fine-Grained PAT is valid and not expired.",
    );
  }

  if (
    response.status === 429 ||
    (response.status === 403 && rateLimitRemaining === "0")
  ) {
    throw new GitHubApiError(
      "RATE_LIMITED",
      429,
      "GitHub API rate limit exceeded. Please wait before retrying.",
      rateLimitResetAt ? { resetAt: rateLimitResetAt } : undefined,
    );
  }

  if (response.status === 403) {
    throw new GitHubApiError(
      "FORBIDDEN",
      403,
      "GitHub denied access to the GraphQL API. Ensure your Fine-Grained PAT has Metadata: Read-only access.",
    );
  }

  let payload: GraphQLCalendarResponse;
  try {
    payload = (await response.json()) as GraphQLCalendarResponse;
  } catch {
    throw new GitHubApiError(
      "INVALID_RESPONSE",
      502,
      `GitHub API returned an unreadable response (HTTP ${response.status}).`,
    );
  }

  if (!response.ok) {
    throw new GitHubApiError(
      "UPSTREAM_ERROR",
      502,
      payload.message
        ? `GitHub API error (${response.status}): ${payload.message}`
        : `GitHub API returned HTTP ${response.status}.`,
    );
  }

  if (payload.errors && payload.errors.length > 0) {
    const notFound = payload.errors.find((err) => err.type === "NOT_FOUND");
    if (notFound) {
      throw new GitHubApiError(
        "NOT_FOUND",
        404,
        `GitHub user "${params.username}" was not found.`,
      );
    }

    const rateLimited = payload.errors.find(
      (err) => err.type === "RATE_LIMITED",
    );
    if (rateLimited) {
      throw new GitHubApiError(
        "RATE_LIMITED",
        429,
        "GitHub GraphQL rate limit exceeded. Please wait before retrying.",
        rateLimitResetAt ? { resetAt: rateLimitResetAt } : undefined,
      );
    }

    throw new GitHubApiError(
      "UPSTREAM_ERROR",
      502,
      payload.errors[0]?.message ?? "GitHub GraphQL returned an error.",
    );
  }

  const user = payload.data?.user;
  if (!user) {
    throw new GitHubApiError(
      "NOT_FOUND",
      404,
      `GitHub user "${params.username}" was not found.`,
    );
  }

  const weeks = user.contributionsCollection?.contributionCalendar?.weeks;
  if (!Array.isArray(weeks)) {
    throw new GitHubApiError(
      "INVALID_RESPONSE",
      502,
      "GitHub GraphQL response was missing contributionCalendar weeks.",
    );
  }

  const days: ContributionDay[] = [];
  for (const week of weeks) {
    if (!Array.isArray(week.contributionDays)) {
      continue;
    }
    for (const day of week.contributionDays) {
      days.push({
        date: day.date,
        count: day.contributionCount,
      });
    }
  }

  return {
    username: user.login,
    name: user.name ?? null,
    year: params.year,
    hasAnyRestrictedContributions: Boolean(
      user.contributionsCollection.hasAnyRestrictedContributions,
    ),
    days,
  };
}
