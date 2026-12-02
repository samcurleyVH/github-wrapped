import "server-only";

/**
 * Single auditable home for all GitHub GraphQL queries in this repository.
 *
 * Hard invariant:
 * - Read-only queries only (zero mutations).
 * - Metadata only (zero source code, blobs, diffs, file contents, or trees).
 */
export const CONTRIBUTION_CALENDAR_QUERY = /* GraphQL */ `
  query ContributionCalendar($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      login
      name
      contributionsCollection(from: $from, to: $to) {
        hasAnyRestrictedContributions
        contributionCalendar {
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
      }
    }
  }
`;
