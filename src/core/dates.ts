const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_UTC_DAY = 86_400_000;

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export interface ParsedUtcDate {
  date: string;
  year: number;
  month: number;
  day: number;
  /** Whole days since 1970-01-01 UTC. Adjacent calendar days always differ by 1. */
  dayNumber: number;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

/**
 * Strictly parses a YYYY-MM-DD calendar date in UTC without local-timezone drift.
 * Returns null for malformed strings or impossible calendar dates (e.g. 2025-02-29).
 */
export function parseUtcDate(value: string): ParsedUtcDate | null {
  const match = ISO_DATE_RE.exec(value);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12) {
    return null;
  }

  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    return null;
  }

  const utcMs = Date.UTC(year, month - 1, day);
  return {
    date: value,
    year,
    month,
    day,
    dayNumber: Math.floor(utcMs / MS_PER_UTC_DAY),
  };
}
