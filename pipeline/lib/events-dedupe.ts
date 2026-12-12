// Merge the same show found on several pages. Key: artistId + date + venue,
// where venues match if their names share a distinctive word ("Club Space" /
// "Space Miami"). buzz = number of other distinct sites that list the show.
import type { Event } from "../../shared/schema.ts";
import { slugify } from "../../shared/metros.ts";
import { hostLabel } from "./events-fetch.ts";

const VENUE_STOP = new Set(["the", "miami", "club", "bar", "room", "live", "fl", "ftl", "fort", "lauderdale", "beach", "at", "and", "of", "on", "pub", "cafe", "music", "hall", "theater", "theatre", "center"]);

function venueTokens(venue: string): Set<string> {
  const toks = slugify(venue).split("-").filter((t) => t && !VENUE_STOP.has(t));
  return new Set(toks.length ? toks : slugify(venue).split("-"));
}

const PLACE_WORDS = new Set(["miami", "beach", "fort", "lauderdale", "ftl", "fl", "florida", "north", "south", "downtown", "hollywood"]);

/** A city name or street address rather than a venue ("Fort Lauderdale", "353 61st street"). */
function isGenericVenue(v: string): boolean {
  const toks = slugify(v).split("-").filter(Boolean);
  return /\d/.test(v) || toks.every((t) => PLACE_WORDS.has(t));
}

function sameVenue(a: string, b: string): boolean {
  if (isGenericVenue(a) || isGenericVenue(b)) return true;
  const ta = venueTokens(a);
  for (const t of venueTokens(b)) if (ta.has(t)) return true;
  return false;
}

const RANK = (e: Event, venuePages: Set<string>) => (venuePages.has(e.sourceUrl) ? 0 : e.sourceName.includes(".") ? 2 : 1);

/**
 * @param venuePages sourceUrls that are a venue's own calendar (best source).
 * Listings come next; open-web search results last.
 */
export function dedupe(events: Event[], venuePages: Set<string>): Event[] {
  const groups = new Map<string, Event[][]>();
  for (const e of events) {
    const key = `${e.artistId}|${e.date}`;
    const list = groups.get(key) ?? [];
    const g = list.find((grp) => grp.some((x) => sameVenue(x.venue, e.venue)));
    if (g) g.push(e);
    else list.push([e]);
    groups.set(key, list);
  }
  const out: Event[] = [];
  for (const list of groups.values()) {
    for (const grp of list) {
      grp.sort((a, b) => RANK(a, venuePages) - RANK(b, venuePages));
      const best = { ...grp[0]! };
      for (const o of grp.slice(1)) {
        if (isGenericVenue(best.venue) && !isGenericVenue(o.venue)) (best.venue = o.venue), (best.neighborhood = o.neighborhood ?? best.neighborhood);
        best.time ??= o.time;
        best.title ??= o.title;
        best.neighborhood ??= o.neighborhood;
        best.priceText ??= o.priceText;
        best.priceMin ??= o.priceMin;
        best.ticketUrl ??= o.ticketUrl;
        best.isFree ||= o.isFree;
        best.genres = [...new Set([...best.genres, ...o.genres])].slice(0, 4);
        best.moods = [...new Set([...best.moods, ...o.moods])].slice(0, 4);
      }
      best.id = slugify(`${best.artistId} ${best.venue} ${best.date}`);
      const hosts = new Set(grp.map((e) => hostLabel(e.sourceUrl)));
      best.buzz = hosts.size - 1;
      out.push(best);
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "99").localeCompare(b.time ?? "99") || a.venue.localeCompare(b.venue));
}
