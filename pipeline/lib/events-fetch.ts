// Gets page text for the events pipeline from sources.json entries and from
// date-filtered discovery searches. Uses only the shared cached Tavily clients.
// Page text stays in memory and in .cache/ (private); it is never published.
import type { Source } from "../../shared/schema.ts";
import { extract, map, search } from "./tavily.ts";
import { addDays, monthName, monthYear } from "./events-dates.ts";

export interface Page {
  url: string; // real URL Tavily returned; becomes Event.sourceUrl
  sourceName: string;
  kind: "venue" | "listing" | "search";
  venue: string | null; // default venue for single-venue pages
  neighborhood: string | null;
  text: string;
}

/** Counts Tavily calls this run asks for (cache hits included), for the report. */
export const tavilyCalls = { extract: 0, map: 0, search: 0 };

/** Drop images and data URIs: they cost tokens and carry no facts. Keep normal links (ticket URLs). */
export function cleanText(t: string): string {
  return t
    // Keep meaningful alt text (listings often name the venue only in an image), drop the image URL.
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, alt: string) => (/^(Image \d+:?\s*)?$/i.test(alt.trim()) ? "" : `[img: ${alt.replace(/^Image \d+:\s*/i, "")}]`))
    .replace(/\(data:[^)]*\)/g, "")
    .replace(/&lt;iframe[\s\S]*?&lt;\/iframe&gt;/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractOne(url: string, depth: "basic" | "advanced"): Promise<string | null> {
  tavilyCalls.extract++;
  const r = await extract([url], { extractDepth: depth, format: "markdown" });
  const res = r.results[0];
  if (!res || !res.rawContent) return null;
  return cleanText(res.rawContent);
}

const CALENDAR_RE = /event|calendar|schedule|shows|concert|music|lineup|tickets/i;

/** Map a homepage and pick the likeliest calendar pages: shortest matching paths first. */
async function findCalendarPages(homepage: string): Promise<string[]> {
  tavilyCalls.map++;
  const r = await map(homepage, { limit: 40, maxDepth: 1, instructions: "event calendar, upcoming shows, music schedule" });
  return r.results
    .filter((u) => {
      try {
        return CALENDAR_RE.test(new URL(u).pathname);
      } catch {
        return false;
      }
    })
    .sort((a, b) => new URL(a).pathname.split("/").length - new URL(b).pathname.split("/").length || a.length - b.length)
    .slice(0, 2);
}

/** Month-named URLs (e.g. ".../december") follow the current month. */
function currentMonthUrl(url: string, today: string): string {
  return url.replace(/\/(january|february|march|april|may|june|july|august|september|october|november|december)\b/i, `/${monthName(today)}`);
}

export async function fetchSource(source: Source, today: string): Promise<Page[]> {
  const base = {
    sourceName: source.name,
    kind: source.kind,
    venue: source.kind === "venue" ? source.name : null,
    neighborhood: source.neighborhood,
  } as const;
  switch (source.method) {
    case "broken":
      return [];
    case "extract-basic":
    case "extract-advanced": {
      const url = currentMonthUrl(source.url, today);
      const text = await extractOne(url, source.method === "extract-basic" ? "basic" : "advanced");
      return text ? [{ ...base, url, text }] : [];
    }
    case "map-then-extract": {
      const pages: Page[] = [];
      for (const url of await findCalendarPages(source.url)) {
        const text = await extractOne(url, "advanced");
        if (text) pages.push({ ...base, url, text });
      }
      return pages;
    }
    case "search-only": {
      const host = new URL(source.url).hostname.replace(/^www\./, "");
      tavilyCalls.search++;
      const r = await search(`live music concerts this week ${monthYear(today)}`, {
        includeDomains: [host],
        timeRange: "week",
        maxResults: 3,
        includeRawContent: "markdown",
      });
      return r.results.map((x) => ({
        ...base,
        url: x.url,
        text: cleanText(x.rawContent ?? x.content).slice(0, 30000),
      }));
    }
  }
}

// Discovery searches catch venues not on the list. Always date-filtered: plain
// search returns stale roundups from years ago.
export function discoveryQueries(today: string): string[] {
  const my = monthYear(today);
  return [
    `Miami live music concerts this week ${my}`,
    `Miami live jazz this week ${my}`,
    `Miami salsa Cuban live band Little Havana ${my}`,
    `Miami punk hardcore metal show ${my}`,
    `Miami indie rock band show Wynwood Little Haiti ${my}`,
    `Miami techno house DJ party this weekend ${my}`,
    `Miami hip-hop reggaeton R&B concert ${my}`,
    `Miami Beach live music concert ${my}`,
    `Fort Lauderdale live music this week ${my}`,
    `Fort Lauderdale band show bar ${my}`,
    `Miami free live music event this weekend ${my}`,
  ];
}

const SKIP_DOMAINS = ["youtube.com", "tiktok.com", "spotify.com", "music.apple.com", "setlist.fm"];

export async function discoverySearch(query: string, today: string): Promise<Page[]> {
  tavilyCalls.search++;
  const r = await search(query, {
    startDate: threeWeeksBefore(today),
    maxResults: 8,
    includeRawContent: "markdown",
    excludeDomains: SKIP_DOMAINS,
  });
  return r.results.map((x) => ({
    url: x.url,
    sourceName: hostLabel(x.url),
    kind: "search" as const,
    venue: null,
    neighborhood: null,
    text: cleanText(x.rawContent ?? x.content).slice(0, 8000),
  }));
}

/** Published in the last ~3 weeks: listings for this week are posted shortly before. */
function threeWeeksBefore(today: string): string {
  return addDays(today, -21);
}

export function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
