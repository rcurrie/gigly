// Loads the published JSON. Paths are relative to Vite's base so this works on
// GitHub Pages project sites (/<repo>/) as well as locally.
import { ArtistsFile, EventsFile } from "../shared/schema.ts";

const base = import.meta.env.BASE_URL;

export async function loadEvents(metro: string) {
  const res = await fetch(`${base}data/${metro}/events.json`);
  return EventsFile.parse(await res.json());
}

export async function loadArtists() {
  const res = await fetch(`${base}data/artists.json`);
  return ArtistsFile.parse(await res.json());
}
