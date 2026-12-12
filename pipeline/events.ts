// STREAM A (event pipeline) owns this file.
// sources.json -> Tavily extract/map/search -> Claude structured extraction ->
// dedupe -> public/data/<metro>/events.json
import pLimit from "p-limit";
import { EventsFile, type Event } from "../shared/schema.ts";
import { METROS } from "../shared/metros.ts";
import { paths, writeJson } from "./lib/io.ts";
import { loadSources } from "./sources.ts";
import { addDays, todayIn } from "./lib/events-dates.ts";
import { discoveryQueries, discoverySearch, fetchSource, tavilyCalls, type Page } from "./lib/events-fetch.ts";
import { extractFromPage, extractFromPages } from "./lib/events-extract.ts";
import { dedupe } from "./lib/events-dedupe.ts";

const WINDOW_DAYS = 14;

export async function buildEvents(metro: string): Promise<Event[]> {
  const m = METROS[metro];
  if (!m) throw new Error(`unknown metro: ${metro}`);
  const today = todayIn(m.timezone);
  const last = addDays(today, WINDOW_DAYS - 1);
  const { sources } = await loadSources(metro);
  const tavilyLimit = pLimit(6);
  const claudeLimit = pLimit(5);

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

  // 3. Claude extraction: each source page alone; search results 4 per call.
  const jobs: Promise<Event[]>[] = sourcePages.map((p) =>
    claudeLimit(() =>
      extractFromPage(p, today, metro).catch((e) => {
        console.warn(`  extract ${p.url}: FAILED ${(e as Error).message}`);
        return [];
      }),
    ),
  );
  for (let i = 0; i < searchPages.length; i += 4) {
    const batch = searchPages.slice(i, i + 4);
    jobs.push(
      claudeLimit(() =>
        extractFromPages(batch, today, metro).catch((e) => {
          console.warn(`  extract search batch ${i}: FAILED ${(e as Error).message}`);
          return [];
        }),
      ),
    );
  }
  const all = (await Promise.all(jobs)).flat();
  const inWindow = all.filter((e) => e.date >= today && e.date <= last);
  const events = dedupe(inWindow, venuePages);
  console.log(`  extracted ${all.length}, ${inWindow.length} in ${today}..${last}, ${events.length} after dedupe`);
  console.log(`  tavily calls: ${JSON.stringify(tavilyCalls)}`);

  await writeJson(paths.events(metro), EventsFile, { metro, generatedAt: new Date().toISOString(), events });
  return events;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const metro = process.argv[2] ?? "miami";
  const events = await buildEvents(metro);
  console.log(`wrote ${events.length} events for ${metro}`);
}
