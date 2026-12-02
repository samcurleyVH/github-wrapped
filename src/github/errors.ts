import "server-only";

export type GitHubErrorCode =
  | "MISSING_TOKEN"
  | "UNAUTHORIZED"
  | "OVER_SCOPED_TOKEN"
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "UPSTREAM_ERROR"
  | "INVALID_RESPONSE";

export interface GitHubErrorDetails {
  disallowedScopes?: string[];
  resetAt?: string;
}

export class GitHubApiError extends Error {
  readonly code: GitHubErrorCode;
  readonly status: number;
  readonly details?: GitHubErrorDetails;

  constructor(
    code: GitHubErrorCode,
    status: number,
    message: string,
    details?: GitHubErrorDetails,
  ) {
    super(message);
    this.name = "GitHubApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}
