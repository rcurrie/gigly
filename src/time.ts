// Date helpers. Event dates are local Miami dates ("YYYY-MM-DD", "HH:MM"); we
// compare them against "now" expressed in the same timezone, never the viewer's.
import { TIMEZONE } from "./config.ts";

export interface LocalNow {
  date: string; // YYYY-MM-DD in TIMEZONE
  minutes: number; // minutes since local midnight
  weekday: number; // 0 = Sunday
}

export function localNow(now = new Date()): LocalNow {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return {
    date,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    weekday: weekdayOf(date),
  };
}

// Calendar arithmetic on plain dates (UTC noon avoids DST edges).
function toUTC(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}
export function weekdayOf(date: string): number {
  return toUTC(date).getUTCDay();
}
export function addDays(date: string, n: number): string {
  const d = toUTC(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(from: string, to: string): number {
  return Math.round((toUTC(to).getTime() - toUTC(from).getTime()) / 86_400_000);
}
export function minutesOf(time: string | null): number | null {
  if (!time) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(time);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// Hours from now until the show starts (shows with no time count as 8pm).
export function hoursUntil(date: string, time: string | null, now: LocalNow): number {
  const start = minutesOf(time) ?? 20 * 60;
  return (daysBetween(now.date, date) * 1440 + start - now.minutes) / 60;
}

// This weekend: Fri–Sun of the current week; from Mon–Thu, the coming one.
export function weekendRange(now: LocalNow): [string, string] {
  const wd = now.weekday;
  if (wd === 0) return [now.date, now.date];
  const toFri = (5 - wd + 7) % 7;
  const fri = wd === 6 ? addDays(now.date, -1) : addDays(now.date, toFri);
  return [fri < now.date ? now.date : fri, addDays(fri, 2)];
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function dayLabel(date: string, now: LocalNow): string {
  const diff = daysBetween(now.date, date);
  if (diff === 0) return "Tonight";
  if (diff === 1) return "Tomorrow";
  const d = toUTC(date);
  if (diff > 1 && diff < 7) return WEEKDAYS[d.getUTCDay()]!;
  return `${WEEKDAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function fullDate(date: string): string {
  const d = toUTC(date);
  return `${WEEKDAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function timeLabel(time: string | null): string | null {
  const m = minutesOf(time);
  if (m === null) return null;
  const h = Math.floor(m / 60);
  const min = m % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${min ? ":" + String(min).padStart(2, "0") : ""}${h < 12 ? "am" : "pm"}`;
}

export function updatedLabel(iso: string, now = new Date()): string {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "recently";
  const mins = Math.round((now.getTime() - then.getTime()) / 60_000);
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)}h ago`;
  return then.toLocaleDateString("en-US", { timeZone: TIMEZONE, month: "short", day: "numeric" });
}
