// STREAM B (artist enrichment) owns this file.
// events.json -> for each artistId not in artists.json (or stale): Tavily search for
// a video -> Claude identity check -> public/data/artists.json
// TODO(stream B): implement enrichArtists.

export async function enrichArtists(metro: string): Promise<void> {
  throw new Error(`enrichArtists(${metro}) not implemented yet`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await enrichArtists(process.argv[2] ?? "miami");
}
