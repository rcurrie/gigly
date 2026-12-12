// Date helpers for the events pipeline. Everything is a plain YYYY-MM-DD in the
// metro's timezone: listings say "Sat, Dec 12" with no year, and the next
// upcoming match wins.

/** Today's date (YYYY-MM-DD) in the given IANA timezone. Override with EVENTS_TODAY for tests. */
export function todayIn(timezone: string, now = new Date()): string {
  if (process.env.EVENTS_TODAY) return process.env.EVENTS_TODAY;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isValid(y: number, m: number, d: number): boolean {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Resolve month/day (+ optional year) to YYYY-MM-DD. Without a year, picks this
 * year if that date is today or later, else next year. Returns null if invalid.
 */
export function resolveDate(month: number, day: number, year: number | null, today: string): string | null {
  if (year != null) return isValid(year, month, day) ? `${year}-${pad(month)}-${pad(day)}` : null;
  const thisYear = Number(today.slice(0, 4));
  for (const y of [thisYear, thisYear + 1]) {
    if (!isValid(y, month, day)) continue;
    const ymd = `${y}-${pad(month)}-${pad(day)}`;
    if (ymd >= today) return ymd;
  }
  return null;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export function monthName(ymd: string): string {
  return MONTHS[Number(ymd.slice(5, 7)) - 1]!;
}

/** "December 2026" */
export function monthYear(ymd: string): string {
  const m = monthName(ymd);
  return `${m[0]!.toUpperCase()}${m.slice(1)} ${ymd.slice(0, 4)}`;
}
