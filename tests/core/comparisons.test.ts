import { describe, expect, it } from "vitest";

import { computePublicComparisons } from "@/core";

describe("computePublicComparisons", () => {
  it("computes honest percentages and multipliers against public baselines", () => {
    const results = computePublicComparisons(
      500,
      [
        {
          nameWithOwner: "vitejs/vite",
          url: "https://github.com/vitejs/vite",
          stargazerCount: 70000,
          commitsInYear: 2000,
        },
        {
          nameWithOwner: "small/repo",
          url: "https://github.com/small/repo",
          stargazerCount: 1200,
          commitsInYear: 250,
        },
      ],
      2026,
    );

    expect(results).toEqual([
      {
        nameWithOwner: "vitejs/vite",
        url: "https://github.com/vitejs/vite",
        stargazerCount: 70000,
        repoCommits: 2000,
        userCommits: 500,
        ratio: 0.25,
        percentageOfRepo: 25,
        summary:
          "Your 500 commits equal 25% of vitejs/vite's 2,000 default-branch commits in 2026.",
      },
      {
        nameWithOwner: "small/repo",
        url: "https://github.com/small/repo",
        stargazerCount: 1200,
        repoCommits: 250,
        userCommits: 500,
        ratio: 2,
        percentageOfRepo: 200,
        summary:
          "Your 500 commits equal 2x small/repo's 250 default-branch commits in 2026.",
      },
    ]);
  });

  it("guards against zero-division when a baseline repo has 0, negative, or NaN commits", () => {
    const results = computePublicComparisons(
      120,
      [
        {
          nameWithOwner: "archived/zero",
          url: "https://github.com/archived/zero",
          stargazerCount: 100,
          commitsInYear: 0,
        },
        {
          nameWithOwner: "archived/negative",
          url: "https://github.com/archived/negative",
          stargazerCount: -5,
          commitsInYear: -10,
        },
        {
          nameWithOwner: "archived/nan",
          url: "https://github.com/archived/nan",
          stargazerCount: Number.NaN,
          commitsInYear: Number.NaN,
        },
      ],
      2026,
    );

    for (const item of results) {
      expect(item.repoCommits).toBe(0);
      expect(item.ratio).toBeNull();
      expect(item.percentageOfRepo).toBeNull();
      expect(item.summary).toContain("no recorded default-branch commits in 2026");
    }
  });

  it("handles 0 user commits cleanly", () => {
    const [result] = computePublicComparisons(
      0,
      [
        {
          nameWithOwner: "facebook/react",
          url: "https://github.com/facebook/react",
          stargazerCount: 230000,
          commitsInYear: 1500,
        },
      ],
      2026,
    );

    expect(result.ratio).toBe(0);
    expect(result.percentageOfRepo).toBe(0);
    expect(result.summary).toBe(
      "0 commits compared to 1,500 default-branch commits on facebook/react in 2026.",
    );
  });

  it("labels comparisons as visible commits when restricted private contributions exist", () => {
    const [result] = computePublicComparisons(
      4,
      [
        {
          nameWithOwner: "vitejs/vite",
          url: "https://github.com/vitejs/vite",
          stargazerCount: 84000,
          commitsInYear: 1000,
        },
      ],
      2026,
      1643,
    );

    expect(result.summary).toBe(
      "Your 4 visible commits equal 0.4% of vitejs/vite's 1,000 default-branch commits in 2026 (excludes 1,643 restricted private contributions).",
    );
  });
});
