import "server-only";

/**
 * Single auditable home for all GitHub GraphQL queries in this repository.
 *
 * Hard invariant:
 * - Read-only queries only (zero mutations).
 * - Metadata only (zero source code, blobs, diffs, file contents, trees, or commit messages).
 */
export const CONTRIBUTION_CALENDAR_QUERY = /* GraphQL */ `
  query ContributionCalendar($login: String!, $from: DateTime!, $to: DateTime!) {
    viewer {
      login
    }
    user(login: $login) {
      login
      name
      contributionsCollection(from: $from, to: $to) {
        hasAnyRestrictedContributions
        restrictedContributionsCount
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        totalPullRequestReviewContributions
        totalRepositoryContributions
        contributionCalendar {
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
        commitContributionsByRepository(maxRepositories: 100) {
          contributions {
            totalCount
          }
          repository {
            nameWithOwner
            url
            isPrivate
            primaryLanguage {
              name
              color
            }
            languages(first: 5, orderBy: { field: SIZE, direction: DESC }) {
              edges {
                size
                node {
                  name
                  color
                }
              }
            }
          }
        }
      }
    }
  }
`;

export const VIEWER_CONTRIBUTION_QUERY = /* GraphQL */ `
  query ViewerContributionCalendar($from: DateTime!, $to: DateTime!) {
    viewer {
      login
      name
      contributionsCollection(from: $from, to: $to) {
        hasAnyRestrictedContributions
        restrictedContributionsCount
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        totalPullRequestReviewContributions
        totalRepositoryContributions
        contributionCalendar {
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
        commitContributionsByRepository(maxRepositories: 100) {
          contributions {
            totalCount
          }
          repository {
            nameWithOwner
            url
            isPrivate
            primaryLanguage {
              name
              color
            }
            languages(first: 5, orderBy: { field: SIZE, direction: DESC }) {
              edges {
                size
                node {
                  name
                  color
                }
              }
            }
          }
        }
      }
    }
  }
`;

export const VIEWER_PRIVATE_REPOS_QUERY = /* GraphQL */ `
  query ViewerPrivateRepositories(
    $since: GitTimestamp!
    $until: GitTimestamp!
    $prQuery: String!
    $reviewQuery: String!
    $issueQuery: String!
  ) {
    prs: search(query: $prQuery, type: ISSUE) {
      issueCount
    }
    reviews: search(query: $reviewQuery, type: ISSUE) {
      issueCount
    }
    issues: search(query: $issueQuery, type: ISSUE) {
      issueCount
    }
    viewer {
      repositories(
        first: 100
        privacy: PRIVATE
        ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]
        isFork: false
        orderBy: { field: PUSHED_AT, direction: DESC }
      ) {
        nodes {
          nameWithOwner
          url
          isPrivate
          createdAt
          primaryLanguage {
            name
            color
          }
          languages(first: 5, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
          defaultBranchRef {
            target {
              ... on Commit {
                history(since: $since, until: $until) {
                  totalCount
                }
              }
            }
          }
        }
      }
    }
  }
`;

export const PUBLIC_BASELINES_QUERY = /* GraphQL */ `
  query PublicRepoBaselines($since: GitTimestamp!, $until: GitTimestamp!) {
    vite: repository(owner: "vitejs", name: "vite") {
      nameWithOwner
      url
      stargazerCount
      defaultBranchRef {
        target {
          ... on Commit {
            history(since: $since, until: $until) {
              totalCount
            }
          }
        }
      }
    }
    react: repository(owner: "facebook", name: "react") {
      nameWithOwner
      url
      stargazerCount
      defaultBranchRef {
        target {
          ... on Commit {
            history(since: $since, until: $until) {
              totalCount
            }
          }
        }
      }
    }
    nextjs: repository(owner: "vercel", name: "next.js") {
      nameWithOwner
      url
      stargazerCount
      defaultBranchRef {
        target {
          ... on Commit {
            history(since: $since, until: $until) {
              totalCount
            }
          }
        }
      }
    }
  }
`;
