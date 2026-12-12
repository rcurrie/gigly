// Filter state and the predicate that applies it. Kept free of DOM code.
import { HIDE_AFTER_START_HOURS } from "./config.ts";
import { isCheap, type Show } from "./rank.ts";
import { addDays, hoursUntil, weekendRange, type LocalNow } from "./time.ts";

export type When = "all" | "tonight" | "weekend" | "week";

export interface Filters {
  when: When;
  genres: Set<string>; // empty = any
  neighborhood: string | null;
  cheap: boolean;
  hasVideo: boolean;
  local: boolean;
}

export const emptyFilters = (): Filters => ({
  when: "all",
  genres: new Set(),
  neighborhood: null,
  cheap: false,
  hasVideo: false,
  local: false,
});

export function isUpcoming(show: Show, now: LocalNow): boolean {
  const { date, time } = show.event;
  if (date < now.date) return false;
  if (date === now.date && time) return hoursUntil(date, time, now) > -HIDE_AFTER_START_HOURS;
  return true;
}

export function hasVideo(show: Show): boolean {
  return !!show.artist?.video && show.artist.identity !== "none";
}

export function matches(show: Show, f: Filters, now: LocalNow): boolean {
  const e = show.event;
  if (f.when === "tonight" && e.date !== now.date) return false;
  if (f.when === "weekend") {
    const [from, to] = weekendRange(now);
    if (e.date < from || e.date > to) return false;
  }
  if (f.when === "week" && e.date > addDays(now.date, 6)) return false;
  if (f.genres.size && !e.genres.some((g) => f.genres.has(g))) return false;
  if (f.neighborhood && (e.neighborhood ?? "Other") !== f.neighborhood) return false;
  if (f.cheap && !isCheap(e)) return false;
  if (f.hasVideo && !hasVideo(show)) return false;
  if (f.local && show.artist?.isLocal !== true) return false;
  return true;
}
