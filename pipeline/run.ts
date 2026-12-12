// Full daily run for one metro: events, then artist enrichment.
// Owned by main; wire in new stages here when merging.
import { buildEvents } from "./events.ts";
import { enrichArtists } from "./artists.ts";

const metro = process.argv[2] ?? "miami";
const events = await buildEvents(metro);
console.log(`events: ${events.length}`);
await enrichArtists(metro);
console.log("done");
