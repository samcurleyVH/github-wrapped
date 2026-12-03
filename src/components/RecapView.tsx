"use client";

import { useEffect, useState } from "react";

import type { Recap } from "@/core";

import { RecapControls } from "./RecapControls";

interface ApiErrorDetails {
  disallowedScopes?: string[];
  resetAt?: string;
}

interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: ApiErrorDetails;
  };
}

interface RecapViewProps {
  username: string;
  year: string;
  currentYear: number;
}

type FetchState =
  | { status: "loading" }
  | {
      status: "error";
      code?: string;
      message: string;
      details?: ApiErrorDetails;
    }
  | { status: "ready"; recap: Recap };

function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

function formatResetTime(iso: string | undefined): string | null {
  if (!iso) {
    return null;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function getErrorHeading(code?: string): string {
  switch (code) {
    case "MISSING_TOKEN":
      return "Add your local GitHub token";
    case "UNAUTHORIZED":
      return "GitHub token was rejected";
    case "OVER_SCOPED_TOKEN":
      return "Over-scoped GitHub token refused";
    case "NOT_FOUND":
      return "GitHub user not found";
    case "RATE_LIMITED":
      return "GitHub API rate limit reached";
    case "MISSING_USERNAME":
      return "Enter a GitHub username to get started";
    case "INVALID_USERNAME":
    case "INVALID_YEAR":
      return "Check your recap inputs";
    default:
      return "Could not load your GitHub Recap";
  }
}

export function RecapView({ username, year, currentYear }: RecapViewProps) {
  const [state, setState] = useState<FetchState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setState({ status: "loading" });

      const query = new URLSearchParams();
      if (username) {
        query.set("username", username);
      }
      if (year) {
        query.set("year", year);
      }

      try {
        const res = await fetch(`/api/recap?${query.toString()}`, {
          signal: controller.signal,
        });
        const body = (await res.json()) as Recap & ApiErrorPayload;

        if (controller.signal.aborted) {
          return;
        }

        if (!res.ok) {
          setState({
            status: "error",
            code: body.error?.code,
            message:
              body.error?.message ??
              `Failed to load recap (HTTP ${res.status}).`,
            details: body.error?.details,
          });
          return;
        }

        setState({ status: "ready", recap: body });
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        setState({
          status: "error",
          message:
            err instanceof Error
              ? err.message
              : "Network error while loading recap.",
        });
      }
    }

    void load();

    return () => {
      controller.abort();
    };
  }, [username, year]);

  return (
    <div className="space-y-6">
      <RecapControls
        key={`${username}:${year}`}
        initialUsername={username}
        initialYear={year}
        currentYear={currentYear}
        isLoading={state.status === "loading"}
      />

      {state.status === "loading" && (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8">
          <p className="text-sm font-medium uppercase tracking-widest text-emerald-400">
            GitHub Recap
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-zinc-100">
            Loading {year} recap{username ? ` for @${username}` : ""}...
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            Fetching metadata-only contribution stats from GitHub GraphQL.
          </p>
        </section>
      )}

      {state.status === "error" && (
        <section className="rounded-2xl border border-red-900/60 bg-red-950/30 p-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-red-400">
            {state.code ?? "RECAP_ERROR"}
          </p>
          <h1 className="mt-2 text-xl font-semibold text-zinc-100">
            {getErrorHeading(state.code)}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-300">
            {state.message}
          </p>

          {state.details?.disallowedScopes &&
            state.details.disallowedScopes.length > 0 && (
              <div className="mt-4 space-y-2">
                <p className="text-xs font-medium uppercase tracking-wider text-red-300">
                  Disallowed token scopes detected
                </p>
                <div className="flex flex-wrap gap-2">
                  {state.details.disallowedScopes.map((scope) => (
                    <span
                      key={scope}
                      className="rounded-md border border-red-800/80 bg-red-950/60 px-2 py-0.5 font-mono text-xs text-red-200"
                    >
                      {scope}
                    </span>
                  ))}
                </div>
              </div>
            )}

          {state.code === "RATE_LIMITED" &&
            formatResetTime(state.details?.resetAt) && (
              <p className="mt-4 text-xs text-zinc-400">
                Rate limit resets around:{" "}
                <span className="font-medium text-zinc-200">
                  {formatResetTime(state.details?.resetAt)}
                </span>
              </p>
            )}

          {(state.code === "MISSING_TOKEN" ||
            state.code === "UNAUTHORIZED" ||
            state.code === "OVER_SCOPED_TOKEN") && (
            <p className="mt-4 text-xs text-zinc-400">
              Minimal permission setup: create a short-lived Fine-Grained PAT
              with <span className="text-zinc-200">Metadata: Read-only</span>{" "}
              only, add it to{" "}
              <code className="rounded bg-zinc-900 px-1.5 py-0.5 text-zinc-200">
                .env.local
              </code>
              , and restart the local server.
            </p>
          )}
        </section>
      )}

      {state.status === "ready" && <RecapContent recap={state.recap} />}
    </div>
  );
}

function RecapContent({ recap }: { recap: Recap }) {
  const { totalContributions, longestStreak, busiestMonth, activeDays } =
    recap.highlights;
  const { longestBreak, busiestWeekday, weekdayBreakdown } = recap.rhythm;
  const { busiestDay } = recap.funFacts;
  const maxWeekdayContributions = busiestWeekday?.contributions ?? 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            GitHub Recap · {recap.year}
            {activeDays.isYearToDate ? " (Year to Date)" : ""}
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-zinc-50">
            {recap.name
              ? `${recap.name} (@${recap.username})`
              : `@${recap.username}`}
          </h1>
          <p className="text-sm text-zinc-400">
            Metadata-only contribution summary — no source code is ever read.
          </p>
        </div>

        {recap.persona && (
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/25 px-4 py-3 sm:max-w-xs">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-400">
              Developer Persona
            </p>
            <p className="mt-1 text-lg font-bold text-zinc-50">
              {recap.persona.title}
            </p>
            <p className="mt-1 text-xs text-zinc-300">{recap.persona.tagline}</p>
          </div>
        )}
      </header>

      {recap.warnings.length > 0 && (
        <aside
          aria-label="Notices"
          className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-xs text-amber-200"
        >
          {recap.warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </aside>
      )}

      {totalContributions === 0 ? (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-zinc-400">
            Quiet Year · {recap.year}
          </p>
          <h2 className="mt-2 text-2xl font-semibold text-zinc-100">
            No recorded contributions for @{recap.username} in {recap.year}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">
            Try picking another year above. If your work is in private
            repositories, make sure your local Fine-Grained PAT has{" "}
            <span className="text-zinc-200">Metadata: Read-only</span> on those
            repositories.
          </p>
        </section>
      ) : (
        <>
          <section
            aria-label="Highlights"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <article className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Total Contributions
              </p>
              <p className="mt-2.5 text-3xl font-bold text-emerald-400">
                {formatNumber(totalContributions)}
              </p>
              <p className="mt-1.5 text-xs text-zinc-500">
                Recorded across {recap.year}
              </p>
            </article>

            <article className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Active Days
              </p>
              <p className="mt-2.5 text-3xl font-bold text-cyan-400">
                {formatNumber(activeDays.activeDays)}{" "}
                <span className="text-base font-medium text-zinc-400">
                  / {formatNumber(activeDays.totalDays)}
                </span>
              </p>
              <p className="mt-1.5 text-xs text-zinc-500">
                {activeDays.percentage}% of{" "}
                {activeDays.isYearToDate ? "days so far" : "the year"}
              </p>
            </article>

            <article className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Longest Streak
              </p>
              <p className="mt-2.5 text-3xl font-bold text-sky-400">
                {formatNumber(longestStreak.days)}{" "}
                <span className="text-base font-medium text-zinc-300">
                  {longestStreak.days === 1 ? "day" : "days"}
                </span>
              </p>
              <p className="mt-1.5 text-xs text-zinc-500">
                {longestStreak.startDate && longestStreak.endDate
                  ? `${longestStreak.startDate} to ${longestStreak.endDate}`
                  : "No active streak"}
              </p>
            </article>

            <article className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Busiest Month
              </p>
              <p className="mt-2.5 text-2xl font-bold text-violet-400">
                {busiestMonth ? busiestMonth.label : "—"}
              </p>
              <p className="mt-1.5 text-xs text-zinc-500">
                {busiestMonth
                  ? `${formatNumber(busiestMonth.contributions)} contributions`
                  : "No monthly activity"}
              </p>
            </article>
          </section>

          {recap.persona && recap.persona.traits.length > 0 && (
            <section
              aria-label="Persona Breakdown"
              className="grid gap-3 sm:grid-cols-3"
            >
              {recap.persona.traits.map((trait) => (
                <article
                  key={trait.axis}
                  className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4"
                >
                  <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    {trait.axis}
                  </p>
                  <p className="mt-1 text-base font-semibold text-emerald-300">
                    {trait.label}
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">{trait.evidence}</p>
                </article>
              ))}
            </section>
          )}

          <section
            aria-label="Calendar Rhythm"
            className="grid gap-4 md:grid-cols-2"
          >
            <article className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6">
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Busiest Day of the Week
              </p>
              <p className="mt-2 text-2xl font-bold text-fuchsia-400">
                {busiestWeekday ? busiestWeekday.label : "—"}
              </p>
              <div className="mt-4 space-y-2">
                {weekdayBreakdown.map((day) => {
                  const widthPct =
                    maxWeekdayContributions > 0
                      ? `${(day.contributions / maxWeekdayContributions) * 100}%`
                      : "0%";
                  return (
                    <div
                      key={day.weekday}
                      className="flex items-center gap-3 text-xs"
                    >
                      <span className="w-10 text-zinc-400">
                        {day.label.slice(0, 3)}
                      </span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-fuchsia-400/80"
                          style={{ width: widthPct }}
                        />
                      </div>
                      <span className="w-12 text-right font-mono text-zinc-300">
                        {formatNumber(day.contributions)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </article>

            <div className="flex flex-col gap-4">
              <article className="flex-1 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6">
                <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Longest Break / Vacation
                </p>
                {longestBreak && longestBreak.days > 0 ? (
                  <>
                    <p className="mt-2 text-3xl font-bold text-teal-400">
                      {formatNumber(longestBreak.days)}{" "}
                      <span className="text-base font-medium text-zinc-300">
                        {longestBreak.days === 1 ? "day" : "days"}
                      </span>
                    </p>
                    <p className="mt-1.5 text-xs text-zinc-500">
                      {longestBreak.startDate} to {longestBreak.endDate}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-zinc-300">
                    Zero days off — you contributed every single day in this
                    window!
                  </p>
                )}
              </article>

              <article className="flex-1 rounded-2xl border border-amber-500/30 bg-amber-950/20 p-6">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                  Fun Fact · Busiest Single Day
                </p>
                {busiestDay ? (
                  <p className="mt-2 text-base text-zinc-100">
                    Your peak day was{" "}
                    <span className="font-semibold text-amber-300">
                      {busiestDay.date}
                    </span>{" "}
                    with{" "}
                    <span className="font-semibold text-amber-300">
                      {formatNumber(busiestDay.contributions)}
                    </span>{" "}
                    {busiestDay.contributions === 1
                      ? "contribution"
                      : "contributions"}
                    .
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-zinc-400">
                    No single-day peak for {recap.year}.
                  </p>
                )}
              </article>
            </div>
          </section>

          <section
            aria-label="Activity Mix"
            className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6"
          >
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Activity Mix
            </p>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-5">
              <div>
                <p className="text-xs text-zinc-500">Commits</p>
                <p className="mt-1 text-2xl font-bold text-zinc-100">
                  {formatNumber(recap.activityMix.commits)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Pull Requests</p>
                <p className="mt-1 text-2xl font-bold text-zinc-100">
                  {formatNumber(recap.activityMix.pullRequests)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">PR Reviews</p>
                <p className="mt-1 text-2xl font-bold text-zinc-100">
                  {formatNumber(recap.activityMix.reviews)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Issues</p>
                <p className="mt-1 text-2xl font-bold text-zinc-100">
                  {formatNumber(recap.activityMix.issues)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Repos Created</p>
                <p className="mt-1 text-2xl font-bold text-zinc-100">
                  {formatNumber(recap.activityMix.repositoriesCreated)}
                </p>
              </div>
            </div>
            {recap.activityMix.restrictedContributions > 0 && (
              <p className="mt-4 text-xs text-zinc-500">
                Includes {formatNumber(recap.activityMix.restrictedContributions)}{" "}
                restricted private contributions not broken down by repository.
              </p>
            )}
          </section>

          <section
            aria-label="Top Repositories and Languages"
            className="grid gap-4 md:grid-cols-2"
          >
            <article className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Top Repositories
                </p>
                <span className="text-xs text-zinc-500">
                  {formatNumber(recap.topRepos.totalActiveRepos)}
                  {recap.topRepos.cappedAtMaxRepositories ? "+" : ""} active
                </span>
              </div>

              {recap.topRepos.items.length > 0 ? (
                <ol className="mt-4 space-y-3">
                  {recap.topRepos.items.map((repo, index) => (
                    <li
                      key={repo.nameWithOwner}
                      className="flex items-center justify-between gap-3 border-b border-zinc-800/70 pb-2.5 last:border-b-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-zinc-500">
                            #{index + 1}
                          </span>
                          <a
                            href={repo.url}
                            target="_blank"
                            rel="noreferrer"
                            className="truncate text-sm font-medium text-zinc-100 hover:text-emerald-400"
                          >
                            {repo.nameWithOwner}
                          </a>
                          {repo.isPrivate && (
                            <span className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-zinc-300">
                              Private
                            </span>
                          )}
                        </div>
                        {repo.primaryLanguage && (
                          <p className="mt-0.5 flex items-center gap-1.5 pl-6 text-xs text-zinc-500">
                            <span
                              className="inline-block h-2 w-2 rounded-full"
                              style={{
                                backgroundColor:
                                  repo.primaryLanguage.color ?? "#71717a",
                              }}
                            />
                            {repo.primaryLanguage.name}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 font-mono text-xs text-emerald-300">
                        {formatNumber(repo.commits)}{" "}
                        {repo.commits === 1 ? "commit" : "commits"}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-4 text-sm text-zinc-400">
                  No repository-level commit breakdown available for{" "}
                  {recap.year}.
                </p>
              )}
              {recap.includesPrivateRepoHistory && (
                <p className="mt-4 text-[11px] leading-relaxed text-zinc-500">
                  Private repository counts reflect your authored default-branch
                  commits in private repos accessible to your local token
                  (metadata &amp; counts only; no source code is read).
                </p>
              )}
              {recap.activityMix.restrictedContributions > 0 && (
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
                  Only repositories visible to your token are listed (
                  {formatNumber(recap.activityMix.restrictedContributions)}{" "}
                  remaining restricted private contributions are not broken down
                  by repo).
                </p>
              )}
            </article>

            <article className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6">
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Top Active-Repo Languages
              </p>

              {recap.topLanguages.items.length > 0 ? (
                <ul className="mt-4 space-y-3">
                  {recap.topLanguages.items.map((lang) => (
                    <li key={lang.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 font-medium text-zinc-200">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full"
                            style={{
                              backgroundColor: lang.color ?? "#34d399",
                            }}
                          />
                          {lang.name}
                        </span>
                        <span className="font-mono text-zinc-400">
                          {lang.percentage}%
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${lang.percentage}%`,
                            backgroundColor: lang.color ?? "#34d399",
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-zinc-400">
                  No language metadata found across active repositories.
                </p>
              )}

              <p className="mt-4 text-[11px] leading-relaxed text-zinc-500">
                {recap.topLanguages.disclaimer}
              </p>
            </article>
          </section>

          {recap.comparisons.length > 0 && (
            <section
              aria-label="Public Baseline Comparisons"
              className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6"
            >
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Public Baseline Comparisons · {recap.year}
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {recap.comparisons.map((comparison) => (
                  <article
                    key={comparison.nameWithOwner}
                    className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4"
                  >
                    <a
                      href={comparison.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm font-semibold text-zinc-100 hover:text-emerald-400"
                    >
                      {comparison.nameWithOwner}
                    </a>
                    <p className="mt-1 text-xs text-zinc-500">
                      {formatNumber(comparison.repoCommits)} default-branch
                      commits · {formatNumber(comparison.stargazerCount)} stars
                    </p>
                    <p className="mt-3 text-xs leading-relaxed text-zinc-300">
                      {comparison.summary}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {recap.hasAnyRestrictedContributions && (
        <p className="text-xs text-zinc-500">
          Note: Includes private contribution counts visible to your
          token/profile settings (metadata only; no repository code is ever
          read).
        </p>
      )}
    </div>
  );
}
