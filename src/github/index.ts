import "server-only";

export {
  clearGitHubCaches,
  fingerprintToken,
  PUBLIC_BASELINES_TTL_MS,
  publicBaselinesCache,
  TtlCache,
  USER_SNAPSHOT_TTL_MS,
  userSnapshotCache,
} from "./cache";
export type { TtlCacheOptions } from "./cache";
export { fetchContributionSnapshot, fetchPublicBaselines } from "./client";
export type {
  FetchContributionSnapshotParams,
  FetchPublicBaselinesParams,
} from "./client";
export { GitHubApiError } from "./errors";
export type { GitHubErrorCode, GitHubErrorDetails } from "./errors";
export {
  CONTRIBUTION_CALENDAR_QUERY,
  PUBLIC_BASELINES_QUERY,
  VIEWER_CONTRIBUTION_QUERY,
  VIEWER_PRIVATE_REPOS_QUERY,
} from "./queries";
export { inspectTokenScopes, parseOAuthScopes } from "./scope-guard";
export type { TokenScopeCheckResult } from "./scope-guard";
