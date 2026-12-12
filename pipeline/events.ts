// STREAM A (event pipeline) owns this file.
// sources.json -> Tavily extract/search -> Claude structured extraction ->
// dedupe -> public/data/<metro>/events.json
// TODO(stream A): implement buildEvents.
import type { Event } from "../shared/schema.ts";

export async function buildEvents(metro: string): Promise<Event[]> {
  throw new Error(`buildEvents(${metro}) not implemented yet`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await buildEvents(process.argv[2] ?? "miami");
}
