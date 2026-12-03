import "server-only";

import type {
  ContributionDay,
  ContributionSnapshot,
  LanguageSize,
  PublicRepoBaseline,
  RepoContribution,
  SupplementalPrivateActivity,
} from "@/core";

import {
  fingerprintToken,
  publicBaselinesCache,
  userSnapshotCache,
  type TtlCache,
} from "./cache";
import { GitHubApiError } from "./errors";
import {
  CONTRIBUTION_CALENDAR_QUERY,
  PUBLIC_BASELINES_QUERY,
  VIEWER_CONTRIBUTION_QUERY,
  VIEWER_PRIVATE_REPOS_QUERY,
} from "./queries";
import { inspectTokenScopes } from "./scope-guard";

const GITHUB_GRAPHQL_ENDPOINT = "https://api.github.com/graphql";

interface GraphQLContributionDay {
  date: string;
  contributionCount: number;
}

interface GraphQLContributionWeek {
  contributionDays: GraphQLContributionDay[];
}

interface GraphQLLanguageNode {
  name: string;
  color: string | null;
}

interface GraphQLLanguageEdge {
  size: number;
  node: GraphQLLanguageNode | null;
}

interface GraphQLCommitRepoContribution {
  contributions?: {
    totalCount?: number;
  };
  repository?: {
    nameWithOwner: string;
    url: string;
    isPrivate: boolean;
    primaryLanguage: GraphQLLanguageNode | null;
    languages?: {
      edges?: Array<GraphQLLanguageEdge | null> | null;
    } | null;
  } | null;
}

interface GraphQLUserContributionNode {
  id?: string | null;
  login: string;
  name: string | null;
  contributionsCollection: {
    hasAnyRestrictedContributions: boolean;
    restrictedContributionsCount?: number;
    totalCommitContributions?: number;
    totalPullRequestContributions?: number;
    totalIssueContributions?: number;
    totalPullRequestReviewContributions?: number;
    totalRepositoryContributions?: number;
    contributionCalendar: {
      weeks: GraphQLContributionWeek[];
    };
    commitContributionsByRepository?: GraphQLCommitRepoContribution[];
  };
}

interface GraphQLCalendarData {
  viewer?: {
    id?: string | null;
    login?: string | null;
  } | null;
  user: GraphQLUserContributionNode | null;
}

interface GraphQLViewerCalendarData {
  viewer: GraphQLUserContributionNode | null;
}

interface GraphQLPrivateRepoNode {
  nameWithOwner: string;
  url: string;
  isPrivate: boolean;
  createdAt?: string | null;
  primaryLanguage: GraphQLLanguageNode | null;
  languages?: {
    edges?: Array<GraphQLLanguageEdge | null> | null;
  } | null;
  defaultBranchRef?: {
    target?: {
      history?: {
        totalCount?: number;
      } | null;
    } | null;
  } | null;
}

interface GraphQLViewerPrivateReposData {
  prs?: { issueCount?: number } | null;
  issues?: { issueCount?: number } | null;
  viewer?: {
    repositories?: {
      nodes?: Array<GraphQLPrivateRepoNode | null> | null;
    } | null;
  } | null;
}

interface GraphQLBaselineRepo {
  nameWithOwner: string;
  url: string;
  stargazerCount: number;
  defaultBranchRef?: {
    target?: {
      history?: {
        totalCount?: number;
      } | null;
    } | null;
  } | null;
}

interface GraphQLBaselinesData {
  vite?: GraphQLBaselineRepo | null;
  react?: GraphQLBaselineRepo | null;
  nextjs?: GraphQLBaselineRepo | null;
}

interface GraphQLResponse<TData> {
  data?: TData;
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
  /** Skip reading/writing the in-memory TTL cache when true. */
  bypassCache?: boolean;
  /** Optional cache instance override for testing. */
  cache?: TtlCache<ContributionSnapshot>;
}

export interface FetchPublicBaselinesParams {
  year: number;
  /** Optional token override for testing; defaults to process.env.GITHUB_TOKEN. */
  token?: string;
  /** Optional fetch implementation for testing; defaults to global fetch. */
  fetchImpl?: typeof fetch;
  /** Skip reading/writing the in-memory TTL cache when true. */
  bypassCache?: boolean;
  /** Optional cache instance override for testing. */
  cache?: TtlCache<PublicRepoBaseline[]>;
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

function resolveToken(override?: string): string {
  const token = (override ?? process.env.GITHUB_TOKEN ?? "").trim();
  if (!token) {
    throw new GitHubApiError(
      "MISSING_TOKEN",
      401,
      "GITHUB_TOKEN is not configured. Copy .env.example to .env.local and add a Fine-Grained PAT with Metadata: Read-only.",
    );
  }
  return token;
}

interface ExecuteGraphQLResult<TData> {
  payload: GraphQLResponse<TData>;
  rateLimitResetAt?: string;
  scopeWarning?: string;
}

async function executeGraphQL<TData>(options: {
  query: string;
  variables: Record<string, unknown>;
  token: string;
  fetchImpl?: typeof fetch;
}): Promise<ExecuteGraphQLResult<TData>> {
  const fetchFn = options.fetchImpl ?? fetch;

  let response: Response;
  try {
    response = await fetchFn(GITHUB_GRAPHQL_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${options.token}`,
        "Content-Type": "application/json",
        Accept: "application/vnd.github+json",
        "User-Agent": "github-recap-local",
      },
      body: JSON.stringify({
        query: options.query,
        variables: options.variables,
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

  const scopeWarning =
    scopeCheck.tokenKind === "classic-read-only"
      ? scopeCheck.warning
      : undefined;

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

  let payload: GraphQLResponse<TData>;
  try {
    payload = (await response.json()) as GraphQLResponse<TData>;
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

  return { payload, rateLimitResetAt, scopeWarning };
}

function normalizeRepoContributions(
  rawRepos: GraphQLCommitRepoContribution[] | undefined,
): RepoContribution[] {
  if (!Array.isArray(rawRepos)) {
    return [];
  }

  const normalized: RepoContribution[] = [];
  for (const item of rawRepos) {
    if (!item?.repository) {
      continue;
    }

    const languages: LanguageSize[] = [];
    const edges = item.repository.languages?.edges;
    if (Array.isArray(edges)) {
      for (const edge of edges) {
        if (edge?.node?.name && typeof edge.size === "number") {
          languages.push({
            name: edge.node.name,
            color: edge.node.color ?? null,
            size: edge.size,
          });
        }
      }
    }

    normalized.push({
      nameWithOwner: item.repository.nameWithOwner,
      url: item.repository.url,
      isPrivate: Boolean(item.repository.isPrivate),
      commits: item.contributions?.totalCount ?? 0,
      primaryLanguage: item.repository.primaryLanguage
        ? {
            name: item.repository.primaryLanguage.name,
            color: item.repository.primaryLanguage.color ?? null,
          }
        : null,
      languages,
    });
  }

  return normalized;
}

function normalizePrivateRepoNodes(
  rawNodes: Array<GraphQLPrivateRepoNode | null> | null | undefined,
): RepoContribution[] {
  if (!Array.isArray(rawNodes)) {
    return [];
  }

  const normalized: RepoContribution[] = [];
  for (const repo of rawNodes) {
    if (!repo?.nameWithOwner) {
      continue;
    }

    const commits = repo.defaultBranchRef?.target?.history?.totalCount ?? 0;
    if (commits <= 0) {
      continue;
    }

    const languages: LanguageSize[] = [];
    const edges = repo.languages?.edges;
    if (Array.isArray(edges)) {
      for (const edge of edges) {
        if (edge?.node?.name && typeof edge.size === "number") {
          languages.push({
            name: edge.node.name,
            color: edge.node.color ?? null,
            size: edge.size,
          });
        }
      }
    }

    normalized.push({
      nameWithOwner: repo.nameWithOwner,
      url: repo.url,
      isPrivate: Boolean(repo.isPrivate),
      commits,
      primaryLanguage: repo.primaryLanguage
        ? {
            name: repo.primaryLanguage.name,
            color: repo.primaryLanguage.color ?? null,
          }
        : null,
      languages,
      fromPrivateHistory: true,
    });
  }

  return normalized;
}

export async function fetchContributionSnapshot(
  params: FetchContributionSnapshotParams,
): Promise<ContributionSnapshot> {
  const token = resolveToken(params.token);
  const cache = params.cache ?? userSnapshotCache;
  const cacheKey = `${fingerprintToken(token)}:${params.username.toLowerCase()}:${params.year}`;

  if (!params.bypassCache) {
    const cached = cache.get(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const from = `${params.year}-01-01T00:00:00Z`;
  const to = `${params.year}-12-31T23:59:59Z`;

  const { payload, rateLimitResetAt, scopeWarning } =
    await executeGraphQL<GraphQLCalendarData>({
      query: CONTRIBUTION_CALENDAR_QUERY,
      variables: {
        login: params.username,
        from,
        to,
      },
      token,
      fetchImpl: params.fetchImpl,
    });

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

  let resolvedUser: GraphQLUserContributionNode = user;
  let viewerId = payload.data?.viewer?.id ?? null;
  const warnings: string[] = scopeWarning ? [scopeWarning] : [];
  let degradedFallback = false;

  // When querying the authenticated viewer's own profile and GitHub reports restricted
  // private contributions, try querying `viewer` directly so GitHub evaluates private
  // repository visibility in the authenticated viewer context.
  const viewerLogin = payload.data?.viewer?.login;
  if (
    user.contributionsCollection?.hasAnyRestrictedContributions &&
    viewerLogin &&
    viewerLogin.toLowerCase() === user.login.toLowerCase()
  ) {
    try {
      const viewerResult = await executeGraphQL<GraphQLViewerCalendarData>({
        query: VIEWER_CONTRIBUTION_QUERY,
        variables: { from, to },
        token,
        fetchImpl: params.fetchImpl,
      });
      if (viewerResult.payload.errors && viewerResult.payload.errors.length > 0) {
        degradedFallback = true;
      }
      const viewerNode = viewerResult.payload.data?.viewer;
      if (viewerNode?.id) {
        viewerId = viewerNode.id;
      }
      if (
        viewerNode &&
        Array.isArray(
          viewerNode.contributionsCollection?.contributionCalendar?.weeks,
        )
      ) {
        const prevRepos =
          user.contributionsCollection.commitContributionsByRepository?.length ??
          0;
        const viewerRepos =
          viewerNode.contributionsCollection.commitContributionsByRepository
            ?.length ?? 0;
        const prevRestricted =
          user.contributionsCollection.restrictedContributionsCount ?? 0;
        const viewerRestricted =
          viewerNode.contributionsCollection.restrictedContributionsCount ?? 0;

        if (viewerRepos > prevRepos || viewerRestricted < prevRestricted) {
          resolvedUser = viewerNode;
        }
      }
    } catch (viewerError) {
      if (
        viewerError instanceof GitHubApiError &&
        viewerError.code === "OVER_SCOPED_TOKEN"
      ) {
        throw viewerError;
      }
      degradedFallback = true;
    }
  }

  const collection = resolvedUser.contributionsCollection;
  const weeks = collection?.contributionCalendar?.weeks;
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

  const repositories = normalizeRepoContributions(
    collection.commitContributionsByRepository,
  );

  let supplementalPrivateActivity: SupplementalPrivateActivity | undefined;

  // Fine-Grained PATs do not un-restrict `contributionsCollection` on private repos,
  // but `viewer.repositories(privacy: PRIVATE)` + count-only `search(type: ISSUE)` honor
  // repository read permissions (Metadata, Contents, Pull requests, Issues: Read-only).
  // Filter default-branch commit history strictly by `author: { id: $viewerId }` so
  // shared/team private repositories never inflate the user's commit counts.
  if (
    collection.hasAnyRestrictedContributions &&
    viewerLogin &&
    viewerId &&
    viewerLogin.toLowerCase() === resolvedUser.login.toLowerCase()
  ) {
    try {
      const dateRange = `${params.year}-01-01..${params.year}-12-31`;
      const privateReposResult =
        await executeGraphQL<GraphQLViewerPrivateReposData>({
          query: VIEWER_PRIVATE_REPOS_QUERY,
          variables: {
            since: from,
            until: to,
            viewerId,
            prQuery: `author:${resolvedUser.login} is:pr created:${dateRange}`,
            issueQuery: `author:${resolvedUser.login} is:issue created:${dateRange}`,
          },
          token,
          fetchImpl: params.fetchImpl,
        });

      const hasPrivateErrors = Boolean(
        privateReposResult.payload.errors &&
          privateReposResult.payload.errors.length > 0,
      );
      if (hasPrivateErrors) {
        degradedFallback = true;
        warnings.push(
          "Private repository breakdown was partially unavailable; showing available metadata.",
        );
      }

      const privateData = privateReposResult.payload.data;
      const rawPrivateNodes = privateData?.viewer?.repositories?.nodes;
      const privateRepos = normalizePrivateRepoNodes(rawPrivateNodes);
      const existingKeys = new Set(
        repositories.map((repo) => repo.nameWithOwner.toLowerCase()),
      );

      for (const privateRepo of privateRepos) {
        if (!existingKeys.has(privateRepo.nameWithOwner.toLowerCase())) {
          repositories.push(privateRepo);
          existingKeys.add(privateRepo.nameWithOwner.toLowerCase());
        }
      }

      const ownerPrefix = `${resolvedUser.login.toLowerCase()}/`;
      const yearPrefix = `${params.year}-`;
      const privateReposCreated = Array.isArray(rawPrivateNodes)
        ? rawPrivateNodes.filter(
            (node) =>
              node?.nameWithOwner?.toLowerCase().startsWith(ownerPrefix) &&
              node.createdAt?.startsWith(yearPrefix),
          ).length
        : 0;

      const supplementalPRs = privateData?.prs?.issueCount ?? 0;
      const supplementalIssues = privateData?.issues?.issueCount ?? 0;

      if (
        supplementalPRs > 0 ||
        supplementalIssues > 0 ||
        privateReposCreated > 0
      ) {
        supplementalPrivateActivity = {
          pullRequests: supplementalPRs,
          issues: supplementalIssues,
          repositoriesCreated: privateReposCreated,
        };
      }
    } catch (privateError) {
      if (
        privateError instanceof GitHubApiError &&
        privateError.code === "OVER_SCOPED_TOKEN"
      ) {
        throw privateError;
      }
      degradedFallback = true;
      warnings.push(
        "Private repository breakdown could not be loaded; showing available metadata.",
      );
    }
  }

  const snapshot: ContributionSnapshot = {
    username: resolvedUser.login,
    name: resolvedUser.name ?? null,
    year: params.year,
    hasAnyRestrictedContributions: Boolean(
      collection.hasAnyRestrictedContributions,
    ),
    days,
    activityCounts: {
      commits: collection.totalCommitContributions ?? 0,
      pullRequests: collection.totalPullRequestContributions ?? 0,
      issues: collection.totalIssueContributions ?? 0,
      reviews: collection.totalPullRequestReviewContributions ?? 0,
      repositoriesCreated: collection.totalRepositoryContributions ?? 0,
      restrictedContributions: collection.restrictedContributionsCount ?? 0,
    },
    ...(supplementalPrivateActivity ? { supplementalPrivateActivity } : {}),
    repositories,
    ...(warnings.length > 0 ? { warnings } : {}),
  };

  // Never cache degraded fallback responses so transient errors recover on next request.
  if (!params.bypassCache && !degradedFallback) {
    cache.set(cacheKey, snapshot);
  }

  return snapshot;
}

const EXPECTED_BASELINE_COUNT = 3;

export async function fetchPublicBaselines(
  params: FetchPublicBaselinesParams,
): Promise<PublicRepoBaseline[]> {
  const token = resolveToken(params.token);
  const cache = params.cache ?? publicBaselinesCache;
  const cacheKey = `${fingerprintToken(token)}:${params.year}`;

  if (!params.bypassCache) {
    const cached = cache.get(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const since = `${params.year}-01-01T00:00:00Z`;
  const until = `${params.year}-12-31T23:59:59Z`;

  const { payload, rateLimitResetAt } =
    await executeGraphQL<GraphQLBaselinesData>({
      query: PUBLIC_BASELINES_QUERY,
      variables: { since, until },
      token,
      fetchImpl: params.fetchImpl,
    });

  if (payload.errors && payload.errors.length > 0) {
    const rateLimited = payload.errors.find(
      (err) => err.type === "RATE_LIMITED",
    );
    if (rateLimited) {
      throw new GitHubApiError(
        "RATE_LIMITED",
        429,
        "GitHub GraphQL rate limit exceeded while fetching public baselines.",
        rateLimitResetAt ? { resetAt: rateLimitResetAt } : undefined,
      );
    }

    throw new GitHubApiError(
      "UPSTREAM_ERROR",
      502,
      payload.errors[0]?.message ??
        "GitHub GraphQL returned an error while fetching public baselines.",
    );
  }

  const rawRepos = [
    payload.data?.vite,
    payload.data?.react,
    payload.data?.nextjs,
  ].filter((repo): repo is GraphQLBaselineRepo => Boolean(repo?.nameWithOwner));

  if (rawRepos.length < EXPECTED_BASELINE_COUNT) {
    throw new GitHubApiError(
      "INVALID_RESPONSE",
      502,
      "GitHub GraphQL returned an incomplete set of public baseline repositories.",
    );
  }

  const baselines: PublicRepoBaseline[] = rawRepos.map((repo) => ({
    nameWithOwner: repo.nameWithOwner,
    url: repo.url,
    stargazerCount: repo.stargazerCount ?? 0,
    commitsInYear: repo.defaultBranchRef?.target?.history?.totalCount ?? 0,
  }));

  if (!params.bypassCache) {
    cache.set(cacheKey, baselines);
  }

  return baselines;
}
