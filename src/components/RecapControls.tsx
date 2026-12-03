"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

const MIN_GITHUB_YEAR = 2008;

interface RecapControlsProps {
  initialUsername: string;
  initialYear: string;
  currentYear: number;
  isLoading: boolean;
}

export function RecapControls({
  initialUsername,
  initialYear,
  currentYear,
  isLoading,
}: RecapControlsProps) {
  const router = useRouter();
  const yearOptions: number[] = [];
  for (let y = currentYear; y >= MIN_GITHUB_YEAR; y -= 1) {
    yearOptions.push(y);
  }

  const parsedInitialYear = Number(initialYear);
  const safeInitialYear =
    /^\d{4}$/.test(initialYear) &&
    parsedInitialYear >= MIN_GITHUB_YEAR &&
    parsedInitialYear <= currentYear
      ? initialYear
      : String(currentYear);

  const [usernameInput, setUsernameInput] = useState(initialUsername);
  const [yearInput, setYearInput] = useState(safeInitialYear);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = usernameInput.trim();
    const query = new URLSearchParams();
    if (trimmed) {
      query.set("username", trimmed);
    }
    if (yearInput) {
      query.set("year", yearInput);
    }
    router.push(`/?${query.toString()}`);
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Choose GitHub username and year"
      className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 sm:flex-row sm:items-end"
    >
      <div className="flex-1">
        <label
          htmlFor="recap-username"
          className="block text-xs font-medium uppercase tracking-wider text-zinc-400"
        >
          GitHub Username
        </label>
        <input
          id="recap-username"
          name="username"
          type="text"
          value={usernameInput}
          onChange={(event) => setUsernameInput(event.target.value)}
          placeholder="octocat"
          autoComplete="off"
          spellCheck={false}
          className="mt-1.5 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-emerald-400 focus:outline-none"
        />
      </div>

      <div className="sm:w-32">
        <label
          htmlFor="recap-year"
          className="block text-xs font-medium uppercase tracking-wider text-zinc-400"
        >
          Year
        </label>
        <select
          id="recap-year"
          name="year"
          value={yearInput}
          onChange={(event) => setYearInput(event.target.value)}
          className="mt-1.5 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-emerald-400 focus:outline-none"
        >
          {yearOptions.map((optionYear) => (
            <option key={optionYear} value={String(optionYear)}>
              {optionYear}
            </option>
          ))}
        </select>
      </div>

      <button
        type="submit"
        disabled={isLoading}
        className="rounded-xl bg-emerald-500 px-5 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isLoading ? "Loading..." : "View Recap"}
      </button>
    </form>
  );
}
