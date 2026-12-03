import { NextRequest, NextResponse } from "next/server";

import { computeRecap, type PublicRepoBaseline } from "@/core";
import {
  fetchContributionSnapshot,
  fetchPublicBaselines,
  GitHubApiError,
} from "@/github";

const GITHUB_USERNAME_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;
const MIN_GITHUB_YEAR = 2008;

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;

  const rawUsername =
    searchParams.get("username")?.trim() ||
    process.env.DEFAULT_GITHUB_USERNAME?.trim() ||
    "";

  if (!rawUsername) {
    return NextResponse.json(
      {
        error: {
          code: "MISSING_USERNAME",
          message:
            "Provide ?username=<login> or set DEFAULT_GITHUB_USERNAME in .env.local.",
        },
      },
      { status: 400 },
    );
  }

  if (!GITHUB_USERNAME_RE.test(rawUsername)) {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_USERNAME",
          message: `Invalid GitHub username "${rawUsername}".`,
        },
      },
      { status: 400 },
    );
  }

  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const rawYear = searchParams.get("year")?.trim();
  let year = currentYear;

  if (rawYear) {
    if (!/^\d{4}$/.test(rawYear)) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_YEAR",
            message: `Year must be a 4-digit number between ${MIN_GITHUB_YEAR} and ${currentYear}.`,
          },
        },
        { status: 400 },
      );
    }

    const parsedYear = Number(rawYear);
    if (parsedYear < MIN_GITHUB_YEAR || parsedYear > currentYear) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_YEAR",
            message: `Year must be between ${MIN_GITHUB_YEAR} and ${currentYear}.`,
          },
        },
        { status: 400 },
      );
    }

    year = parsedYear;
  }

  try {
    const snapshot = await fetchContributionSnapshot({
      username: rawUsername,
      year,
    });

    const warnings = snapshot.warnings ? [...snapshot.warnings] : [];
    let publicBaselines: PublicRepoBaseline[] = [];

    try {
      publicBaselines = await fetchPublicBaselines({ year });
    } catch (baselineError) {
      if (
        baselineError instanceof GitHubApiError &&
        baselineError.code === "OVER_SCOPED_TOKEN"
      ) {
        throw baselineError;
      }
      warnings.push(
        "Public repository baseline comparisons are temporarily unavailable.",
      );
    }

    const asOfDate =
      year === currentYear ? now.toISOString().slice(0, 10) : null;

    const recap = computeRecap({
      ...snapshot,
      asOfDate,
      publicBaselines,
      warnings,
    });

    return NextResponse.json(recap, { status: 200 });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return NextResponse.json(
        {
          error: {
            code: error.code,
            message: error.message,
            ...(error.details ? { details: error.details } : {}),
          },
        },
        { status: error.status },
      );
    }

    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "Unexpected error while generating your GitHub Recap.",
        },
      },
      { status: 500 },
    );
  }
}
