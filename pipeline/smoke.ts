// `npm run smoke`: one uncached Tavily search + one Claude call, to check keys and network.
import { z } from "zod";
import { structured, MODEL, modelFor } from "./lib/claude.ts";
import { search } from "./lib/tavily.ts";

const r = await search("Churchill's Pub Miami", { maxResults: 1 }, 0);
console.log(`tavily ok: ${r.results.length} result(s)`);
const out = await structured({
  name: "smoke",
  schema: z.object({ genre: z.string() }),
  system: "Answer in one word.",
  user: "Which music genre is Churchill's Pub in Miami best known for?",
  ttlHours: 0,
});
console.log(`claude ok (${MODEL}):`, out);
console.log(`stage models: events=${modelFor("events")} artists=${modelFor("artists")}`);
