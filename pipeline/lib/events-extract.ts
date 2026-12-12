// Page text -> Event objects, via Claude structured output (shared client).
// Claude reports the date as listed (month/day/year?) and code resolves the
// year, so "Sat, Dec 12" always means the next upcoming Dec 12.
import { z } from "zod";
import { Genre, Mood, type Event } from "../../shared/schema.ts";
import { METROS, slugify } from "../../shared/metros.ts";
import { structured, type StructuredRequest } from "./claude.ts";
import { resolveDate } from "./events-dates.ts";
import type { Page } from "./events-fetch.ts";

const Extracted = z.object({
  shows: z.array(
    z.object({
      pageIndex: z.number().int().describe("Index of the [PAGE n] block this show was found in"),
      headliner: z.string().describe("Main performing act, exactly as listed (no 'presents', no tour name)"),
      supportingActs: z.array(z.string()).describe("Other acts on the bill, in listed order"),
      title: z.string().nullable().describe("Event/series/tour title if different from the headliner, else null"),
      venue: z.string().describe("Venue name as listed"),
      county: z.enum(["Miami-Dade", "Broward", "Palm Beach", "Monroe", "other", "unknown"]),
      neighborhood: z.enum(METROS.miami!.neighborhoods as [string, ...string[]]).nullable(),
      dateAsListed: z.string().describe("The date text exactly as it appears on the page"),
      month: z.number().int().min(1).max(12),
      day: z.number().int().min(1).max(31),
      year: z.number().int().nullable().describe("Only if the page states the year (in the date or its month header); else null"),
      time: z.string().nullable().describe("Start (or doors) time, HH:MM 24h, only if listed"),
      genres: z.array(Genre),
      moods: z.array(Mood),
      priceText: z.string().nullable().describe("Price exactly as listed, else null"),
      priceMin: z.number().nullable().describe("Lowest listed USD price, else null"),
      isFree: z.boolean().describe("True only if the page says free / no cover"),
      ticketUrl: z.string().nullable().describe("Ticket link URL copied verbatim from the page, else null"),
    }),
  ),
});
type Show = z.infer<typeof Extracted>["shows"][number];

function systemPrompt(metroName: string, today: string): string {
  return `You extract live music shows from event listing pages for ${metroName}, Florida.
Today is ${today} (America/New_York).

Rules:
- Only live music performances: bands, singers, musicians, DJs at clubs, concerts, jazz/salsa nights, music festivals. Skip trivia, karaoke, comedy, theater, ballet, film, markets, runs, classes, art fairs, private events and venue hours/happy hours with no performer.
- Only shows in the Miami / Miami Beach / Fort Lauderdale area. Skip other cities (West Palm, Orlando, Tampa, Boca Raton, Delray, Key West, etc.).
- Never invent anything. Every field must come from the page text. If a show's date cannot be read from the page, skip the show. Unknown fields are null.
- A recurring series ("every Monday") counts only for dates the page lists explicitly.
- dateAsListed: copy the date text verbatim. month/day: the calendar date of the show. year: only when the page states it (e.g. "December 12, 2026", or under a "january 2027" header); otherwise null.
- headliner: the PERFORMER (a band, artist, DJ, orchestra, ensemble or choir), never the event title, series, theme or tour. It is used to look up a video of the act, so it must be a name you could search for. Look for the performer anywhere in the listing, including the description, not only the title:
  - "Latin Jazz Concert with Solar Rhythms" -> headliner "Solar Rhythms", title "Latin Jazz Concert".
  - "Jazz at the Dunns: An Intimate Holiday Jazz Experience" featuring Dr. Zachary Bartholomew -> headliner "Dr. Zachary Bartholomew", title "Jazz at the Dunns: An Intimate Holiday Jazz Experience".
  - "Free Christmas Concert: O Holy Night" by the Church of the Epiphany Adult Choir -> headliner "Church of the Epiphany Adult Choir", title "Free Christmas Concert: O Holy Night".
  - "Mood Child: Manda Moor & Sirus Hood" -> headliner "Manda Moor", supportingActs ["Sirus Hood"], title "Mood Child".
  - "HAVASI SYMPHONIC: Journey of Wonders" -> headliner "HAVASI", title "HAVASI SYMPHONIC: Journey of Wonders".
  Only when no performer is named anywhere in the listing ("Salsero Sunday", "Live Jazz") use the series name as headliner. Strip "presents", "live", "(DJ set)", "& Friends", "at <venue>", tour names and "+ guests" from headliner. Put others on the bill in supportingActs.
- county: the county the venue is in: "Miami-Dade" (Miami, Miami Beach, Coral Gables, Hialeah, Homestead, Key Biscayne...), "Broward" (Fort Lauderdale, Hollywood, Sunrise, Pompano Beach, Dania Beach...), "Palm Beach", "Monroe" (Key West and the Florida Keys), "other" for anywhere else, or "unknown" if neither the page nor your knowledge of the venue says.
- venue: the venue name as listed (a city or street address is not a venue; check image captions like "[img: FTL War Memorial Auditorium]" next to the show). For a single-venue page the venue is that venue unless a show says otherwise (e.g. Club Space lists rooms "Terrace", "Floyd", "The Ground": use "Club Space" for Terrace, "Floyd" for Floyd, "The Ground" for The Ground).
- neighborhood: pick from the list only if you know where the venue is (Little Havana = Calle Ocho; Little Haiti includes Churchill's; Wynwood includes Midtown/Edgewater/Allapattah-adjacent Wynwood; Downtown includes Park West/Omni; Fort Lauderdale includes all of Broward). Otherwise "Other" if clearly in the metro, or null.
- genres: 1–3 from the enum that fit the act/listing. moods: 0–3 from the enum that clearly fit (e.g. "late-night" for shows starting 10pm or later, "dance" for clubs/salsa, "loud" for punk/metal, "outdoor" for bandshells/open-air, "intimate" for small jazz rooms, "family-friendly" only if stated or all-ages daytime).
- time: 24h "HH:MM" from the listed start or doors time, else null.
- ticketUrl: only a URL that appears in the page text for that show.
- Each show once per page.`;
}

const CHUNK = 14000;

/** Split long text on line boundaries so one call never needs a huge output. */
function chunk(text: string): string[] {
  if (text.length <= CHUNK) return [text];
  const out: string[] = [];
  let cur = "";
  for (const line of text.split("\n")) {
    if (cur.length + line.length > CHUNK && cur) {
      out.push(cur);
      cur = "";
    }
    cur += line.slice(0, CHUNK) + "\n";
  }
  if (cur.trim()) out.push(cur);
  return out;
}

/** One Claude call over one or more pages. `origin` is set when the pages are chunks of one source page. */
export interface ExtractJob {
  pages: Page[];
  origin: Page | null;
}

/** Plan every extraction call: each source page alone (chunked), search results `perCall` per call. */
export function extractionJobs(sourcePages: Page[], searchPages: Page[], perCall = 4): ExtractJob[] {
  const jobs: ExtractJob[] = [];
  for (const page of sourcePages) for (const text of chunk(page.text)) jobs.push({ pages: [{ ...page, text }], origin: page });
  for (let i = 0; i < searchPages.length; i += perCall) jobs.push({ pages: searchPages.slice(i, i + perCall), origin: null });
  return jobs;
}

/** The Claude request for one job. Pages are labelled so each show maps back to its real URL. */
export function jobRequest(job: ExtractJob, today: string, metro: string): StructuredRequest<typeof Extracted> {
  const m = METROS[metro]!;
  const user = job.pages
    .map(
      (p, i) =>
        `[PAGE ${i}] source: ${p.sourceName}${p.venue ? ` (venue page for ${p.venue}${p.neighborhood ? `, ${p.neighborhood}` : ""})` : ""}\nurl: ${p.url}\n---\n${p.text}\n[END PAGE ${i}]`,
    )
    .join("\n\n");
  return { name: "events", stage: "events", schema: Extracted, system: systemPrompt(m.name, today), user };
}

/** Turn one job's model output into events (validated, in-metro, dated). */
export function jobEvents(job: ExtractJob, res: z.infer<typeof Extracted>, today: string, metro: string): Event[] {
  return res.shows.flatMap((show) => {
    const page = job.pages[show.pageIndex];
    if (!page) return [];
    // A chunk's ticket links are checked against the whole source page.
    return toEvent(show, job.origin ?? page, today, metro) ?? [];
  });
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// Place names outside the metro: a backstop for when the model reports the
// county as "unknown" but the venue string gives the city away.
const OUTSIDE_METRO_RE =
  /\b(key west|key largo|islamorada|marathon|west palm|palm beach|boca raton|delray|jupiter|boynton|lake worth|naples|fort myers|orlando|tampa|st\.? petersburg)\b/i;

function inMetro(show: Show, metro: string): boolean {
  const counties = METROS[metro]!.counties;
  if (show.county !== "unknown" && !counties.includes(show.county)) return false;
  return !OUTSIDE_METRO_RE.test(show.venue);
}

function toEvent(show: Show, page: Page, today: string, metro: string): Event | null {
  if (!inMetro(show, metro)) return null;
  const date = resolveDate(show.month, show.day, show.year, today);
  if (!date) return null;
  const artist = show.headliner.trim();
  const artistId = slugify(artist);
  if (!artistId) return null;
  const venue = show.venue.trim() || page.venue;
  if (!venue) return null;
  // A ticket link must literally be on the page; otherwise it may be made up.
  const ticketUrl = show.ticketUrl && page.text.includes(show.ticketUrl) ? show.ticketUrl : null;
  const support = show.supportingActs.map((s) => s.trim()).filter(Boolean);
  let title = show.title?.trim() || null;
  if (!title && support.length) title = `${artist} with ${support.join(", ")}`;
  else if (title && support.length && !support.some((s) => title!.includes(s))) title = `${title}: ${artist}, ${support.join(", ")}`;
  if (title === artist) title = null;
  const isFree = show.isFree || show.priceMin === 0;
  return {
    id: slugify(`${artistId} ${venue} ${date}`),
    artist,
    artistId,
    title,
    venue,
    // Single-venue pages know their neighborhood; trust that over the model for that venue.
    neighborhood: page.venue && venue === page.venue && page.neighborhood ? page.neighborhood : show.neighborhood,
    date,
    time: show.time && TIME_RE.test(show.time) ? show.time : null,
    genres: [...new Set(show.genres)],
    moods: [...new Set(show.moods)],
    priceText: show.priceText,
    priceMin: isFree ? 0 : show.priceMin,
    isFree,
    ticketUrl,
    sourceUrl: page.url,
    sourceName: page.sourceName,
    buzz: 0,
  };
}

/** Extract events from one source's pages (each page chunked), direct calls. */
export async function extractFromPage(page: Page, today: string, metro: string): Promise<Event[]> {
  const jobs = extractionJobs([page], []);
  const results = await Promise.all(jobs.map((j) => structured(jobRequest(j, today, metro))));
  return results.flatMap((r, i) => jobEvents(jobs[i]!, r, today, metro));
}

/** Extract from several short search-result pages in one call. */
export async function extractFromPages(pages: Page[], today: string, metro: string): Promise<Event[]> {
  if (!pages.length) return [];
  const job: ExtractJob = { pages, origin: null };
  return jobEvents(job, await structured(jobRequest(job, today, metro)), today, metro);
}
