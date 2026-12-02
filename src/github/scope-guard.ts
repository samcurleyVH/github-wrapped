import "server-only";

/**
 * Strict allowlist of classic PAT OAuth scopes that grant read-only metadata
 * without repository code or write permissions.
 *
 * Fine-Grained PATs return an empty/absent `x-oauth-scopes` header and are
 * accepted because GitHub enforces their permissions server-side.
 */
const SAFE_CLASSIC_READ_SCOPES = new Set([
  "read:user",
  "read:org",
  "user:email",
]);

export type TokenScopeCheckResult =
  | {
      ok: true;
      tokenKind: "fine-grained-or-unscoped";
      scopes: string[];
    }
  | {
      ok: true;
      tokenKind: "classic-read-only";
      scopes: string[];
      warning: string;
    }
  | {
      ok: false;
      tokenKind: "classic-overscoped";
      scopes: string[];
      disallowedScopes: string[];
      message: string;
    };

export function parseOAuthScopes(headerValue: string | null | undefined): string[] {
  if (!headerValue) {
    return [];
  }

  return headerValue
    .split(",")
    .map((scope) => scope.trim().toLowerCase())
    .filter((scope) => scope.length > 0);
}

/**
 * Inspects GitHub's `x-oauth-scopes` response header and refuses over-scoped
 * classic tokens (such as `repo`, `public_repo`, `write:*`, `admin:*`, `workflow`, `user`).
 */
export function inspectTokenScopes(
  oauthScopesHeader: string | null | undefined,
): TokenScopeCheckResult {
  const scopes = parseOAuthScopes(oauthScopesHeader);

  if (scopes.length === 0) {
    return {
      ok: true,
      tokenKind: "fine-grained-or-unscoped",
      scopes: [],
    };
  }

  const disallowedScopes = scopes.filter(
    (scope) => !SAFE_CLASSIC_READ_SCOPES.has(scope),
  );

  if (disallowedScopes.length > 0) {
    return {
      ok: false,
      tokenKind: "classic-overscoped",
      scopes,
      disallowedScopes,
      message:
        `Refused over-scoped GitHub token (disallowed scopes: ${disallowedScopes.join(", ")}). ` +
        `Create a short-lived Fine-Grained Personal Access Token with only "Metadata: Read-only" ` +
        `and set it in .env.local.`,
    };
  }

  return {
    ok: true,
    tokenKind: "classic-read-only",
    scopes,
    warning:
      "Classic read-only PAT detected. Prefer a short-lived Fine-Grained PAT with only Metadata: Read-only.",
  };
}
