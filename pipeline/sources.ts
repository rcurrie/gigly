// STREAM A (event pipeline) owns this file.
// Maintains public/data/<metro>/sources.json: the hand-picked venue calendars and
// listing pages, and which Tavily method works for each (see Source.method).
import { readJson, paths } from "./lib/io.ts";
import { SourcesFile } from "../shared/schema.ts";

export async function loadSources(metro: string) {
  return readJson(paths.sources(metro), SourcesFile);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const s = await loadSources(process.argv[2] ?? "miami");
  console.log(`${s.sources.length} sources for ${s.metro}`);
}
