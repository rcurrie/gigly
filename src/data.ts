// Loads the published JSON. Paths are relative to Vite's base so this works on
// GitHub Pages project sites (/<repo>/) as well as locally.
// `fromCache` is true when the service worker answered from its cache because
// the network was down or too slow (see src/sw.js).
import { ArtistsFile, EventsFile } from "../shared/schema.ts";

const base = import.meta.env.BASE_URL;

async function get(path: string): Promise<{ json: unknown; fromCache: boolean }> {
  const res = await fetch(`${base}${path}`);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return { json: await res.json(), fromCache: res.headers.get("x-gigly-source") === "cache" };
}

export async function loadEvents(metro: string) {
  const { json, fromCache } = await get(`data/${metro}/events.json`);
  return { ...EventsFile.parse(json), fromCache };
}

export async function loadArtists() {
  const { json } = await get("data/artists.json");
  return ArtistsFile.parse(json);
}
