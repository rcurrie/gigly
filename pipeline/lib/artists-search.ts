// Tavily searches for one act: YouTube first, SoundCloud for DJs/electronic, a Spanish
// query for Spanish-language acts, Bandcamp only as a fallback, plus one general
// search for hometown/genre context. All through the shared cached `search`.
import type { Genre } from "../../shared/schema.ts";
import { search } from "./tavily.ts";
import { toVideo } from "./artists-media.ts";

/** What we know about the act from the listings it appears in. */
export interface ArtistContext {
  id: string;
  name: string;
  shows: { venue: string; date: string; title: string | null; genres: Genre[]; city?: string }[];
}

export interface Candidate {
  url: string;
  title: string;
  snippet: string; // sent to Claude only; never published
  isVideo: boolean; // a single watchable video/track (toVideo() succeeds)
  query: string;
}

// Results don't go stale quickly for an artist: cache raw searches for a week.
const TTL_HOURS = 24 * 7;
const ELECTRONIC: Genre[] = ["electronic", "house", "techno"];
const SPANISH_GENRES: Genre[] = ["latin", "salsa", "cuban", "reggaeton"];

export function genresOf(ctx: ArtistContext): Genre[] {
  return [...new Set(ctx.shows.flatMap((s) => s.genres))];
}

export function isElectronic(ctx: ArtistContext): boolean {
  return /^dj\b/i.test(ctx.name) || genresOf(ctx).some((g) => ELECTRONIC.includes(g));
}

export function isSpanish(ctx: ArtistContext): boolean {
  return (
    /[áéíóúñ¿¡]/i.test(ctx.name) ||
    /\b(los|las|el|la|del|y|con|banda|orquesta|grupo|conjunto)\b/i.test(ctx.name) ||
    genresOf(ctx).some((g) => SPANISH_GENRES.includes(g))
  );
}

// Listing names that are clearly a night or a bill, not a performer. Skipped before
// any search (saves credits); Claude also guards against these for anything missed.
// Kept narrow on purpose: a bare "Night" would wrongly skip bands like Three Dog Night.
const SERIES = [
  /\b(showcase|open mic|karaoke|comedy|trivia|sessions|presents|brunch|jam session|happy hour|takeover|residency)\b/i,
  /\b(salsa|latin|jazz|bachata|reggae|industry|ladies|throwback|\d0s|emo|goth|punk|metal|disco|soul|funk|house|techno|dance|drag|blues) nights?\b/i,
];

export function looksLikeSeries(name: string): boolean {
  return SERIES.some((re) => re.test(name));
}

const PEOPLE_PROFILE_RE = /^https?:\/\/([a-z]+\.)?linkedin\.com\//i;

export interface SearchStats {
  calls: number;
  credits: number;
}

export async function gatherCandidates(ctx: ArtistContext, stats: SearchStats): Promise<Candidate[]> {
  const q = `"${ctx.name.replace(/"/g, "")}"`;
  const out: Candidate[] = [];
  const seen = new Set<string>();

  async function run(query: string, options: Parameters<typeof search>[1]) {
    const r = await search(query, { maxResults: 8, ...options }, TTL_HOURS);
    stats.calls += 1;
    stats.credits += r.usage?.credits ?? 1;
    for (const x of r.results) {
      // Personal profiles of people who share the act's name (e.g. a LinkedIn
      // "Location: Miami") made the model tag touring acts as local. Drop them.
      if (PEOPLE_PROFILE_RE.test(x.url)) continue;
      const video = toVideo(x.url, x.title);
      const key = video?.url ?? x.url;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        url: video?.url ?? x.url,
        title: x.title,
        snippet: x.content.replace(/\s+/g, " ").slice(0, 300),
        isVideo: video != null,
        query,
      });
    }
  }

  const general = run(`${q} music artist Miami`, {});
  const lookups = [run(`${q} live`, { includeDomains: ["youtube.com"] })];
  if (isSpanish(ctx)) lookups.push(run(`${q} en vivo`, { includeDomains: ["youtube.com"] }));
  if (isElectronic(ctx)) lookups.push(run(q, { includeDomains: ["soundcloud.com"] }));
  await Promise.all([general, ...lookups]);

  if (!out.some((c) => c.isVideo)) await run(q, { includeDomains: ["bandcamp.com"] });
  return out;
}

/** Second pass when every video found was rejected (e.g. all a famous namesake). */
export async function bandcampCandidates(ctx: ArtistContext, stats: SearchStats, have: Candidate[]): Promise<Candidate[]> {
  const q = `"${ctx.name.replace(/"/g, "")}"`;
  if (have.some((c) => c.query === q && c.url.includes("bandcamp.com"))) return [];
  const r = await search(q, { maxResults: 8, includeDomains: ["bandcamp.com"] }, TTL_HOURS);
  stats.calls += 1;
  stats.credits += r.usage?.credits ?? 1;
  const seen = new Set(have.map((c) => c.url));
  return r.results
    .map((x) => {
      const video = toVideo(x.url, x.title);
      return { url: video?.url ?? x.url, title: x.title, snippet: x.content.replace(/\s+/g, " ").slice(0, 300), isVideo: video != null, query: q };
    })
    .filter((c) => !seen.has(c.url));
}
