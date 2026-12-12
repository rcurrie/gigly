// The data contract between the pipeline (writes JSON) and the UI (reads it).
// Owned by main. Streams may ADD optional fields; any other change goes through main.
// Zod is used both to validate files and as the Claude structured-output schema.
import { z } from "zod";

export const GENRES = [
  "latin",
  "salsa",
  "cuban",
  "reggaeton",
  "hip-hop",
  "r&b",
  "jazz",
  "blues",
  "rock",
  "punk",
  "hardcore",
  "metal",
  "indie",
  "folk",
  "country",
  "pop",
  "electronic",
  "house",
  "techno",
  "reggae",
  "world",
  "classical",
  "experimental",
  "other",
] as const;
export const Genre = z.enum(GENRES);
export type Genre = z.infer<typeof Genre>;

export const MOODS = [
  "chill",
  "dance",
  "loud",
  "date-night",
  "late-night",
  "family-friendly",
  "outdoor",
  "intimate",
] as const;
export const Mood = z.enum(MOODS);
export type Mood = z.infer<typeof Mood>;

// A page we pull listings from. public/data/<metro>/sources.json
export const Source = z.object({
  id: z.string(), // slug, e.g. "churchills-pub"
  name: z.string(),
  url: z.string(),
  kind: z.enum(["venue", "listing"]),
  neighborhood: z.string().nullable(),
  // How Tavily gets usable text out of it (found by testing).
  method: z.enum(["extract-basic", "extract-advanced", "map-then-extract", "search-only", "broken"]),
  notes: z.string().nullable(),
});
export type Source = z.infer<typeof Source>;

export const SourcesFile = z.object({
  metro: z.string(),
  updatedAt: z.string(), // ISO timestamp
  sources: z.array(Source),
});
export type SourcesFile = z.infer<typeof SourcesFile>;

// One show. public/data/<metro>/events.json
export const Event = z.object({
  id: z.string(), // stable: slug(artistId + venue + date)
  artist: z.string(), // display name as listed
  artistId: z.string(), // slug; key into artists.json
  title: z.string().nullable(), // event title if different from artist ("Riot Sessions")
  venue: z.string(),
  neighborhood: z.string().nullable(),
  date: z.string(), // YYYY-MM-DD, local time
  time: z.string().nullable(), // HH:MM 24h, local time
  genres: z.array(Genre),
  moods: z.array(Mood),
  priceText: z.string().nullable(), // as listed: "$15 adv / $20 door"
  priceMin: z.number().nullable(), // USD
  isFree: z.boolean(),
  ticketUrl: z.string().nullable(),
  sourceUrl: z.string(), // where we found it; always shown in the UI
  sourceName: z.string(),
  buzz: z.number(), // count of press/listing mentions beyond the source; 0 if none
});
export type Event = z.infer<typeof Event>;

export const EventsFile = z.object({
  metro: z.string(),
  generatedAt: z.string(), // ISO timestamp
  events: z.array(Event),
});
export type EventsFile = z.infer<typeof EventsFile>;

// A performer, looked up once and cached. public/data/artists.json (shared across metros)
export const Video = z.object({
  url: z.string(), // watch URL
  embedUrl: z.string().nullable(), // iframe src, null if not embeddable
  platform: z.enum(["youtube", "soundcloud", "bandcamp", "other"]),
  title: z.string(),
});
export type Video = z.infer<typeof Video>;

export const Artist = z.object({
  id: z.string(), // slug of normalized name
  name: z.string(),
  hometown: z.string().nullable(),
  isLocal: z.boolean().nullable(), // South Florida act; null = unknown
  genres: z.array(Genre),
  soundsLike: z.string().nullable(), // one short line
  video: Video.nullable(),
  // confirmed: video is clearly this act; likely: probably; unverified: found but unsure; none: nothing found
  identity: z.enum(["confirmed", "likely", "unverified", "none"]),
  sourceUrls: z.array(z.string()),
  checkedAt: z.string(), // ISO timestamp; re-check after ~60 days
});
export type Artist = z.infer<typeof Artist>;

export const ArtistsFile = z.object({
  updatedAt: z.string(),
  artists: z.record(z.string(), Artist), // keyed by Artist.id
});
export type ArtistsFile = z.infer<typeof ArtistsFile>;
