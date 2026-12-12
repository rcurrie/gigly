// STREAM A (event pipeline) owns this file.
// sources.json -> Tavily extract/map/search -> Claude structured extraction ->
// dedupe -> public/data/<metro>/events.json
import pLimit from "p-limit";
import { EventsFile, type Event } from "../shared/schema.ts";
import { METROS } from "../shared/metros.ts";
import { paths, readJson, writeJson } from "./lib/io.ts";
import { loadSources } from "./sources.ts";
import { addDays, todayIn } from "./lib/events-dates.ts";
import { discoveryQueries, discoverySearch, fetchSource, tavilyCalls, type Page } from "./lib/events-fetch.ts";
import { extractionJobs, jobEvents, jobRequest } from "./lib/events-extract.ts";
import { structuredMany } from "./lib/claude.ts";
import { existsSync } from "node:fs";
import { dedupe } from "./lib/events-dedupe.ts";

const WINDOW_DAYS = 14;

/** Minutes to wait for an events batch before falling back to direct calls. */
const batchTimeoutMin = () => Number(process.env.EVENTS_BATCH_TIMEOUT_MIN || "25");

/** Outcome of the last buildEvents call, for the run summary and the exit code. */
export const eventsRun = { metro: "", written: false, reason: "", previous: 0, found: 0, claudeCalls: 0, failedCalls: 0 };

export async function buildEvents(metro: string): Promise<Event[]> {
  const m = METROS[metro];
  if (!m) throw new Error(`unknown metro: ${metro}`);
  const today = todayIn(m.timezone);
  const last = addDays(today, WINDOW_DAYS - 1);
  const { sources } = await loadSources(metro);
  const tavilyLimit = pLimit(6);

  // 1. Sources from sources.json.
  const venuePages = new Set<string>();
  const sourcePages = (
    await Promise.all(
      sources.map((s) =>
        tavilyLimit(async () => {
          try {
            const pages = await fetchSource(s, today);
            if (s.kind === "venue") pages.forEach((p) => venuePages.add(p.url));
            console.log(`  source ${s.id}: ${s.method} -> ${pages.length} page(s)`);
            return pages;
          } catch (e) {
            console.warn(`  source ${s.id}: FAILED ${(e as Error).message}`);
            return [];
          }
        }),
      ),
    )
  ).flat();

  // 2. Date-filtered discovery searches for venues not on the list.
  const known = new Set(sourcePages.map((p) => p.url));
  const searchPages: Page[] = [];
  for (const pages of await Promise.all(
    discoveryQueries(today).map((q) =>
      tavilyLimit(() =>
        discoverySearch(q, today).catch((e) => {
          console.warn(`  search "${q}": FAILED ${(e as Error).message}`);
          return [] as Page[];
        }),
      ),
    ),
  )) {
    for (const p of pages) if (!known.has(p.url) && p.text.length > 200) (known.add(p.url), searchPages.push(p));
  }
  console.log(`  ${sourcePages.length} source pages, ${searchPages.length} search pages`);

  // 3. Claude extraction: each source page alone (chunked); search results 4 per call.
  //    EVENTS_BATCH=1 sends the uncached calls as one Message Batch (half price).
  const jobs = extractionJobs(sourcePages, searchPages);
  const results = await structuredMany(
    jobs.map((j) => jobRequest(j, today, metro)),
    { batch: process.env.EVENTS_BATCH === "1", concurrency: 5, batchTimeoutMs: batchTimeoutMin() * 60_000 },
  );
  const all = results.flatMap((r, i) => {
    const job = jobs[i]!;
    if (r instanceof Error) {
      console.warn(`  extract ${job.pages.map((p) => p.url).join(", ")}: FAILED ${r.message}`);
      return [];
    }
    return jobEvents(job, r, today, metro);
  });
  const failedCalls = results.filter((r) => r instanceof Error).length;
  const inWindow = all.filter((e) => e.date >= today && e.date <= last);
  const events = dedupe(inWindow, venuePages);
  console.log(`  extracted ${all.length}, ${inWindow.length} in ${today}..${last}, ${events.length} after dedupe`);
  console.log(`  tavily calls: ${JSON.stringify(tavilyCalls)}`);

  console.log(`  claude calls: ${jobs.length} (${failedCalls} failed)`);

  // Guard: never replace a good file with a broken run (an outage, a bad model
  // setting, sources that all changed at once). Keep the previous file instead.
  // The previous file is usually last week's: it counts every show in its own
  // 14-day window (past ones included), so the comparison stays like for like.
  const previous = existsSync(paths.events(metro)) ? (await readJson(paths.events(metro), EventsFile)).events.length : 0;
  const minRatio = Number(process.env.MIN_EVENTS_RATIO ?? "0.3");
  const tooFew = events.length === 0 || (previous >= 10 && events.length < previous * minRatio);
  eventsRun.metro = metro;
  eventsRun.previous = previous;
  eventsRun.found = events.length;
  eventsRun.claudeCalls = jobs.length;
  eventsRun.failedCalls = failedCalls;
  if (tooFew) {
    eventsRun.written = false;
    eventsRun.reason = `found ${events.length} shows, previous file had ${previous} (minimum ${Math.ceil(previous * minRatio)}); kept the previous file`;
    console.error(`  GUARD: ${eventsRun.reason}`);
    return events;
  }
  await writeJson(paths.events(metro), EventsFile, { metro, generatedAt: new Date().toISOString(), events });
  eventsRun.written = true;
  return events;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const metro = process.argv[2] ?? "miami";
  const events = await buildEvents(metro);
  console.log(eventsRun.written ? `wrote ${events.length} events for ${metro}` : `NOT written: ${eventsRun.reason}`);
  if (!eventsRun.written) process.exitCode = 1;
}
