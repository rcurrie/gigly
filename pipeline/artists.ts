// STREAM B (artist enrichment) owns this file.
// events.json -> for each artistId not in artists.json (or stale): Tavily search for
// a video -> Claude identity check -> public/data/artists.json
//
//   npm run pipeline:artists -- miami                 new + stale (>60 days) artists only
//   npm run pipeline:artists -- miami --refresh       re-check every artist in events.json
//   npm run pipeline:artists -- miami --test-list     also run the hand test list
//   npm run pipeline:artists -- miami --only=zandu,arodes   re-check just these artist ids
import pLimit from "p-limit";
import { existsSync } from "node:fs";
import { Artist, ArtistsFile, EventsFile } from "../shared/schema.ts";
import { paths, readJson, writeJson } from "./lib/io.ts";
import { bandcampCandidates, gatherCandidates, genresOf, looksLikeSeries, type ArtistContext, type SearchStats } from "./lib/artists-search.ts";
import { checkIdentity } from "./lib/artists-identity.ts";
import { toVideo } from "./lib/artists-media.ts";
import { testContexts } from "./lib/artists-testlist.ts";

const STALE_DAYS = 60;
const CONCURRENCY = 4;
/** Cost guard: at most this many lookups per run (ARTISTS_MAX_LOOKUPS). The rest wait for tomorrow. */
const maxLookups = () => Number(process.env.ARTISTS_MAX_LOOKUPS || "60");

/** Outcome of the last enrichArtists call, for the run summary. */
export const artistsRun = { inScope: 0, fresh: 0, due: 0, lookedUp: 0, deferred: 0, errors: 0 };

/** Look up one act. Exported so other stages/tests can reuse it. */
export async function lookupArtist(ctx: ArtistContext, stats: SearchStats, now = new Date()): Promise<Artist> {
  const base = { id: ctx.id, name: ctx.name, checkedAt: now.toISOString() };
  if (looksLikeSeries(ctx.name)) {
    return {
      ...base,
      hometown: null,
      isLocal: null,
      genres: genresOf(ctx),
      soundsLike: null,
      video: null,
      identity: "none",
      sourceUrls: [],
    };
  }
  const candidates = await gatherCandidates(ctx, stats);
  let r = await checkIdentity(ctx, candidates);
  if (r.isPerformer && r.videoIndex == null) {
    const more = await bandcampCandidates(ctx, stats, candidates);
    if (more.some((c) => c.isVideo)) {
      candidates.push(...more);
      r = await checkIdentity(ctx, candidates);
    }
  }
  const chosen = r.videoIndex != null ? candidates[r.videoIndex] : undefined;
  const video = chosen ? toVideo(chosen.url, chosen.title) : null;
  const sourceUrls = [
    ...new Set(
      [chosen, ...r.evidenceIndexes.map((i) => candidates[i])]
        .filter((c): c is NonNullable<typeof c> => c != null)
        .map((c) => c.url)
        // Don't publish links to private people's profiles.
        .filter((u) => !/(^|\.)linkedin\.com\//.test(new URL(u).hostname + "/")),
    ),
  ].slice(0, 5);
  return {
    ...base,
    hometown: r.hometown,
    isLocal: r.isLocal,
    genres: r.genres.length ? r.genres : genresOf(ctx),
    soundsLike: r.soundsLike,
    video,
    identity: video ? r.identity : "none",
    sourceUrls: r.isPerformer ? sourceUrls : [],
  };
}

function contextsFromEvents(events: EventsFile): ArtistContext[] {
  const byId = new Map<string, ArtistContext>();
  for (const e of [...events.events].sort((a, b) => a.date.localeCompare(b.date))) {
    const ctx = byId.get(e.artistId) ?? { id: e.artistId, name: e.artist, shows: [] };
    ctx.shows.push({ venue: e.venue, date: e.date, title: e.title, genres: e.genres });
    byId.set(e.artistId, ctx);
  }
  return [...byId.values()];
}

function isFresh(a: Artist | undefined, now: Date): boolean {
  if (!a) return false;
  return now.getTime() - new Date(a.checkedAt).getTime() < STALE_DAYS * 86_400_000;
}

export async function enrichArtists(
  metro: string,
  opts: { refresh?: boolean; testList?: boolean; only?: string[] } = {},
): Promise<void> {
  const now = new Date();
  const events = await readJson(paths.events(metro), EventsFile);
  const file: ArtistsFile = existsSync(paths.artists())
    ? await readJson(paths.artists(), ArtistsFile)
    : { updatedAt: now.toISOString(), artists: {} };

  const todo: (ArtistContext & { namesake?: boolean })[] = contextsFromEvents(events);
  if (opts.testList) todo.push(...testContexts(now.toISOString().slice(0, 10)));
  const due = opts.only
    ? todo.filter((c) => !c.namesake && opts.only!.includes(c.id))
    : todo.filter((c) => c.namesake || opts.refresh || !isFresh(file.artists[c.id], now));
  // Never-seen acts first, then stale ones; within each, soonest show first (todo is date-ordered).
  const ordered = [...due.filter((c) => !file.artists[c.id]), ...due.filter((c) => file.artists[c.id])];
  const cap = maxLookups();
  const toLookUp = ordered.slice(0, cap);
  const deferred = ordered.length - toLookUp.length;
  console.log(
    `artists: ${todo.length} in scope, ${todo.length - due.length} fresh, ${due.length} due, looking up ${toLookUp.length}` +
      (deferred ? ` (cap ${cap}; ${deferred} deferred to the next run)` : ""),
  );
  Object.assign(artistsRun, { inScope: todo.length, fresh: todo.length - due.length, due: due.length, lookedUp: toLookUp.length, deferred, errors: 0 });

  const stats: SearchStats = { calls: 0, credits: 0 };
  const limit = pLimit(CONCURRENCY);
  const results = await Promise.all(
    toLookUp.map((ctx) =>
      limit(async () => {
        try {
          const a = await lookupArtist(ctx, stats, now);
          const v = a.video ? `${a.video.platform} ${a.video.url} "${a.video.title}"` : "-";
          console.log(`  ${a.identity.padEnd(10)} ${ctx.name}${ctx.namesake ? " [namesake test]" : ""} | ${a.hometown ?? "?"} | local=${a.isLocal} | ${v}`);
          return { ctx, a };
        } catch (err) {
          console.error(`  error      ${ctx.name}: ${(err as Error).message}`);
          return null;
        }
      }),
    ),
  );

  for (const r of results) if (r && !r.ctx.namesake) file.artists[r.a.id] = r.a;
  file.updatedAt = now.toISOString();
  await writeJson(paths.artists(), ArtistsFile, file);

  const done = results.filter((r): r is NonNullable<typeof r> => r != null);
  artistsRun.errors = results.length - done.length;
  const count = (k: Artist["identity"]) => done.filter((r) => r.a.identity === k).length;
  console.log(
    `looked up ${done.length}: confirmed ${count("confirmed")}, likely ${count("likely")}, unverified ${count("unverified")}, none ${count("none")}`,
  );
  console.log(`tavily: ${stats.calls} searches (${stats.credits} credits, cache misses and hits both counted)`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const metro = args.find((a) => !a.startsWith("--")) ?? "miami";
  const only = args.find((a) => a.startsWith("--only="))?.slice("--only=".length).split(",").filter(Boolean);
  await enrichArtists(metro, { refresh: args.includes("--refresh"), testList: args.includes("--test-list"), only });
}
