// Claude identity check: given the act as listed and the search candidates, pick the
// one video that is clearly this act (by index, so every URL comes from a real result)
// or none, and fill hometown / isLocal / genres / soundsLike from the evidence.
import { z } from "zod";
import { Genre } from "../../shared/schema.ts";
import { structured } from "./claude.ts";
import type { ArtistContext, Candidate } from "./artists-search.ts";

export const IdentityResult = z.object({
  isPerformer: z
    .boolean()
    .describe("false if the listed name is an event series, party, showcase, label night or venue night rather than one act"),
  videoIndex: z
    .number()
    .int()
    .nullable()
    .describe("index of the chosen candidate marked VIDEO, or null if none is clearly this act"),
  identity: z.enum(["confirmed", "likely", "unverified", "none"]),
  evidenceIndexes: z
    .array(z.number().int())
    .describe("indexes of candidates (any kind) that support the hometown/genre facts or the identity decision"),
  hometown: z
    .string()
    .nullable()
    .describe("where the act is BASED NOW (City, State/Country) as stated in the evidence; if born in X but based in Y, use Y; null if not stated"),
  hometownQuote: z
    .string()
    .nullable()
    .describe("the exact words, copied from one candidate's title or snippet, that say where the act is from or based (e.g. \"Miami-based DJ\"); null if no candidate says so. A past show or festival in a city is NOT where they are based"),
  isLocal: z
    .boolean()
    .nullable()
    .describe("true only if the evidence says the act is based in South Florida (Miami-Dade, Broward, Palm Beach); null if unknown"),
  genres: z.array(Genre),
  soundsLike: z.string().nullable().describe("one short line, max ~12 words, describing their sound; null if no evidence"),
  reason: z.string().describe("one sentence: why this video/identity (not published)"),
});
export type IdentityResult = z.infer<typeof IdentityResult>;

const SYSTEM = `You verify performers for a South Florida live-music listings site. For one act on a local bill, you get the listing context (venue, date, genres) and web search candidates. Choose the one candidate VIDEO that is clearly this act performing or their own release, or choose none.

The main risk is a NAMESAKE: small local acts often share a name with a famous or unrelated artist. Before choosing a video, check it against the listing:
- Genre/era: a hardcore band at a punk dive is not the 1970s prog-rock band of the same name; a jazz trio at a wine bar is not the arena rock band.
- Scale: an act on a small-club bill (Churchill's Pub, Gramps, ZeyZey, Ball & Chain, Lagniappe, Las Rosas, Bar Nancy, Culture Room, etc.) is rarely a stadium act. If the only videos are of a famous act whose genre does not fit the listing, choose none.
- Location: evidence the act is from or based in South Florida (or is a touring act whose tour includes Miami/Fort Lauderdale on that date) supports the match.
- Do not pick a video that is only a cover of the act's name, a different person with the same name, a lyric video for a song titled like the act, a reaction video, or a compilation.
If two different acts share the name and you cannot tell which one is playing, choose none.

Identity levels (describe the chosen video):
- confirmed: the video is plainly this act AND something ties it to this listing (genre fits and the act is local, or the evidence names the venue/city/tour, or the name is distinctive and the genre fits).
- likely: name and genre fit, no conflicting namesake seen, but nothing ties it to South Florida or this show.
- unverified: a video under this name exists but you cannot check it fits (sparse evidence). Use sparingly.
- none: no video chosen. Always use none when videoIndex is null.

If the listed name is an event series, recurring party, showcase, label/booking-agency bill or comedy night rather than one act (e.g. "Riot Sessions", "Comedy Night", "Asylum Booking showcase"), set isPerformer false, videoIndex null, identity none, and leave hometown/isLocal/soundsLike null.

Hometown and local: hometown is where the act is based now, not where they were born ("Spanish-born, Miami-based" means hometown "Miami, FL"). isLocal is true only when the evidence says the act lives or is based in South Florida. Playing a show here, or a South Florida venue page listing them, does not make an act local; a touring act is not local. Whenever you give a hometown, also fill hometownQuote with the exact words copied from a candidate that say it (e.g. "Spanish-born, Miami-based DJ"); a hometown without such a quote is discarded. If sources disagree about where the act is based, trust the act's own pages and music press, and if it is still unclear use null.

Facts (hometown, isLocal, genres, soundsLike) must come from the candidates' titles/snippets or the listing genres, not from memory of a different act with the same name. If the evidence does not say, use null. genres: use the listing genres plus any the evidence clearly supports. soundsLike: one plain short line in your own words (e.g. "Garage rock with surf guitars and shouted hooks"), not quoted from a page.`;

function render(ctx: ArtistContext, candidates: Candidate[]): string {
  const shows = ctx.shows
    .slice(0, 3)
    .map(
      (s) =>
        `- ${s.date} at ${s.venue}${s.city ? ` (${s.city})` : ""}${s.title ? `, billed as "${s.title}"` : ""}; listing genres: ${s.genres.join(", ") || "unknown"}`,
    )
    .join("\n");
  const list = candidates
    .map((c, i) => `[${i}] ${c.isVideo ? "VIDEO" : "PAGE "} ${c.url}\n    title: ${c.title}\n    snippet: ${c.snippet}`)
    .join("\n");
  return `Act as listed: "${ctx.name}"
Shows in South Florida:
${shows}

Candidates:
${list || "(no results)"}`;
}

export async function checkIdentity(ctx: ArtistContext, candidates: Candidate[]): Promise<IdentityResult> {
  const r = await structured({
    name: "artist-identity",
    stage: "artists",
    schema: IdentityResult,
    system: SYSTEM,
    user: render(ctx, candidates),
    effort: "medium",
    ttlHours: 24 * 30,
  });
  // Enforce the invariants in code rather than trusting the model.
  // Hometown and local need a quote that really appears in the evidence.
  if (!quoteFound(r.hometownQuote, candidates)) {
    r.hometown = null;
    r.isLocal = null;
  }
  r.isLocal = localFromHometown(r.hometown, r.isLocal);
  const chosen = r.videoIndex != null ? candidates[r.videoIndex] : undefined;
  if (!r.isPerformer || !chosen?.isVideo || r.identity === "none") {
    return {
      ...r,
      videoIndex: null,
      identity: "none",
      ...(r.isPerformer ? {} : { hometown: null, isLocal: null, soundsLike: null }),
    };
  }
  return r;
}

// South Florida places, for checking the model's isLocal against its hometown.
// "Hollywood" only counts with FL/Florida (not North Hollywood, CA).
const SOUTH_FLORIDA_RE =
  /\b(miami|miami[- ]dade|fort lauderdale|ft\.? lauderdale|broward|palm beach|boca raton|delray|pompano|hialeah|coral gables|coconut grove|key biscayne|homestead|kendall|doral|aventura|wynwood|little havana|little haiti|south florida)\b|\bhollywood,? (fl|florida)\b/i;

export function isSouthFlorida(place: string): boolean {
  return SOUTH_FLORIDA_RE.test(place);
}

/** A known hometown outside South Florida can't be local; a South Florida one is. Unknown hometown: keep the model's answer. */
export function localFromHometown(hometown: string | null, isLocal: boolean | null): boolean | null {
  if (!hometown) return isLocal;
  return isSouthFlorida(hometown) ? true : isLocal === true ? null : isLocal;
}

const squash = (t: string) => t.toLowerCase().normalize("NFC").replace(/\s+/g, " ").trim();

/** True if the model's hometown quote is copied from some candidate's title or snippet. */
export function quoteFound(quote: string | null, candidates: Candidate[]): boolean {
  if (!quote || squash(quote).length < 4) return false;
  const q = squash(quote);
  return candidates.some((c) => squash(`${c.title} ${c.snippet}`).includes(q));
}
