// Full (weekly) run for one metro: events, then artist enrichment, then a cost
// summary. Exits non-zero when the events guard kept the previous file, so the
// failed run shows up (and GitHub emails the owner) instead of passing quietly.
import "./lib/env.ts";

// Check keys before importing the API clients (they read them at import time).
const missing = ["ANTHROPIC_API_KEY", "TAVILY_API_KEY"].filter((k) => !process.env[k]);
if (missing.length) {
  console.error(
    `Missing ${missing.join(" and ")}. Locally, add to .env. On GitHub: repo Settings > Secrets and variables > Actions, or \`gh secret set ${missing[0]}\`.`,
  );
  process.exit(2);
}

const { pruneCache } = await import("./lib/cache.ts");
const { buildEvents, eventsRun } = await import("./events.ts");
const { enrichArtists, artistsRun } = await import("./artists.ts");
const { writeSummary } = await import("./lib/run-summary.ts");

const metro = process.argv[2] ?? "miami";
const started = Date.now();

// Longest TTL in use is 30 days (artist identity); anything older is dead weight.
const prune = await pruneCache(Number(process.env.CACHE_MAX_AGE_DAYS || "35"));

let failure: unknown;
try {
  const events = await buildEvents(metro);
  console.log(`events: ${events.length}`);
  await enrichArtists(metro);
  console.log("done");
} catch (e) {
  failure = e;
}

await writeSummary({
  metro,
  seconds: (Date.now() - started) / 1000,
  events: eventsRun.metro ? eventsRun : undefined,
  artists: artistsRun.inScope ? artistsRun : undefined,
  prune,
});

if (failure) throw failure;
if (!eventsRun.written) {
  console.error(`events guard: ${eventsRun.reason}`);
  process.exitCode = 1;
}
