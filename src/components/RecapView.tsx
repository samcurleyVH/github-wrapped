"use client";

import { useEffect, useState } from "react";

import type { Recap } from "@/core";

interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: {
      disallowedScopes?: string[];
      resetAt?: string;
    };
  };
}

interface RecapViewProps {
  username: string;
  year: string;
}

type FetchState =
  | { status: "loading" }
  | { status: "error"; code?: string; message: string }
  | { status: "ready"; recap: Recap };

function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

export function RecapView({ username, year }: RecapViewProps) {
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

  if (state.status === "loading") {
    return (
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
    );
  }

  if (state.status === "error") {
    return (
      <section className="rounded-2xl border border-red-900/60 bg-red-950/30 p-8">
        <p className="text-sm font-medium uppercase tracking-widest text-red-400">
          {state.code ?? "Recap Error"}
        </p>
        <h1 className="mt-2 text-xl font-semibold text-zinc-100">
          Could not load your GitHub Recap
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-zinc-300">
          {state.message}
        </p>
      </section>
    );
  }

  const { recap } = state;
  const { totalContributions, longestStreak, busiestMonth } = recap.highlights;
  const { busiestDay } = recap.funFacts;

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
          GitHub Recap · {recap.year}
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-zinc-50">
          {recap.name ? `${recap.name} (@${recap.username})` : `@${recap.username}`}
        </h1>
        <p className="text-sm text-zinc-400">
          Metadata-only contribution summary. Override via URL with{" "}
          <code className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-200">
            ?year=YYYY
          </code>{" "}
          or{" "}
          <code className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-200">
            ?username=login&amp;year=YYYY
          </code>
          .
        </p>
      </header>

      <section
        aria-label="Highlights"
        className="grid gap-4 sm:grid-cols-3"
      >
        <article className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Total Contributions
          </p>
          <p className="mt-3 text-4xl font-bold text-emerald-400">
            {formatNumber(totalContributions)}
          </p>
          <p className="mt-2 text-xs text-zinc-500">
            {totalContributions === 0
              ? `No recorded contributions in ${recap.year}`
              : `Recorded across ${recap.year}`}
          </p>
        </article>

        <article className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Longest Streak
          </p>
          <p className="mt-3 text-4xl font-bold text-sky-400">
            {formatNumber(longestStreak.days)}{" "}
            <span className="text-lg font-medium text-zinc-300">
              {longestStreak.days === 1 ? "day" : "days"}
            </span>
          </p>
          <p className="mt-2 text-xs text-zinc-500">
            {longestStreak.startDate && longestStreak.endDate
              ? `${longestStreak.startDate} to ${longestStreak.endDate}`
              : "No active streak yet"}
          </p>
        </article>

        <article className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Busiest Month
          </p>
          <p className="mt-3 text-3xl font-bold text-violet-400">
            {busiestMonth ? busiestMonth.label : "—"}
          </p>
          <p className="mt-2 text-xs text-zinc-500">
            {busiestMonth
              ? `${formatNumber(busiestMonth.contributions)} contributions`
              : "No monthly activity"}
          </p>
        </article>
      </section>

      <section
        aria-label="Fun Fact"
        className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-6"
      >
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
          Fun Fact · Busiest Single Day
        </p>
        {busiestDay ? (
          <p className="mt-2 text-lg text-zinc-100">
            Your peak day was{" "}
            <span className="font-semibold text-amber-300">
              {busiestDay.date}
            </span>{" "}
            with{" "}
            <span className="font-semibold text-amber-300">
              {formatNumber(busiestDay.contributions)}
            </span>{" "}
            {busiestDay.contributions === 1 ? "contribution" : "contributions"}.
          </p>
        ) : (
          <p className="mt-2 text-sm text-zinc-400">
            No single-day peak yet for {recap.year}.
          </p>
        )}
      </section>

      {recap.hasAnyRestrictedContributions && (
        <p className="text-xs text-zinc-500">
          Note: Includes private contribution counts visible to your token/profile
          settings (metadata only; no repository code is ever read).
        </p>
      )}
    </div>
  );
}
