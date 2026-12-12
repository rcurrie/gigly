// Ranking. Soonest first, nudged up for local acts, buzz and a trustworthy video.
// Score is in "hours": a boost of 12 lets a show jump ahead of one ~12h sooner.
// Tune the weights here; nothing else depends on their values.
import type { Artist, Event } from "../shared/schema.ts";
import { hoursUntil, type LocalNow } from "./time.ts";

export const WEIGHTS = {
  localAct: 18, // artist.isLocal === true
  buzzPerMention: 4, // per press/listing mention beyond the source
  buzzCap: 5, // mentions beyond this don't add more
  video: { confirmed: 14, likely: 10, unverified: 3, none: 0 },
  hasTicketLink: 2,
  freeOrCheap: 3, // free or under $20
};

export interface Show {
  event: Event;
  artist: Artist | null;
}

export function score({ event, artist }: Show, now: LocalNow): number {
  let s = -hoursUntil(event.date, event.time, now);
  if (artist?.isLocal) s += WEIGHTS.localAct;
  s += Math.min(event.buzz, WEIGHTS.buzzCap) * WEIGHTS.buzzPerMention;
  if (artist?.video) s += WEIGHTS.video[artist.identity];
  if (event.ticketUrl) s += WEIGHTS.hasTicketLink;
  if (isCheap(event)) s += WEIGHTS.freeOrCheap;
  return s;
}

export function isCheap(e: Event): boolean {
  return e.isFree || (e.priceMin !== null && e.priceMin < 20);
}

export function rank(shows: Show[], now: LocalNow): Show[] {
  return shows
    .map((show) => ({ show, s: score(show, now) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.show);
}
