// Hand list for testing enrichment before Stream A's real events.json lands.
// `npm run pipeline:artists -- miami --test-list` looks these up alongside events.json.
// Real South Florida acts are written to artists.json like any other act (the cache is
// reused once they show up in events). NAMESAKE cases are made-up bookings of a famous
// name at a small venue in a mismatched genre: they test that the identity check
// refuses the famous act's video, and are printed only, never written.
import type { Genre } from "../../shared/schema.ts";
import type { ArtistContext } from "./artists-search.ts";

interface TestAct {
  name: string;
  venue: string;
  genres: Genre[];
  city?: string;
  namesake?: true;
}

export const TEST_ACTS: TestAct[] = [
  { name: "Jacuzzi Boys", venue: "Churchill's Pub", genres: ["rock", "punk"] },
  { name: "Afrobeta", venue: "Gramps", genres: ["electronic", "pop"] },
  { name: "Spam Allstars", venue: "Ball & Chain", genres: ["latin", "electronic"] },
  { name: "Suénalo", venue: "Ball & Chain", genres: ["latin"] },
  { name: "Locos por Juana", venue: "Ball & Chain", genres: ["latin", "reggae"] },
  { name: "Las Nubes", venue: "Gramps", genres: ["indie", "rock"] },
  { name: "Deaf Poets", venue: "Churchill's Pub", genres: ["rock", "blues"] },
  { name: "Millionyoung", venue: "ZeyZey", genres: ["indie", "electronic"] },
  { name: "PALO!", venue: "Ball & Chain", genres: ["cuban", "salsa"] },
  { name: "Elastic Bond", venue: "Lagniappe", genres: ["latin", "r&b"] },
  { name: "Ketchy Shuby", venue: "Culture Room", genres: ["reggae"], city: "Fort Lauderdale" },
  { name: "Danny Daze", venue: "Club Space", genres: ["techno", "electronic"] },
  { name: "Nick León", venue: "Club Space", genres: ["electronic"] },
  { name: "Rat Bastard", venue: "Churchill's Pub", genres: ["experimental", "punk"] },
  { name: "Plastic Pinks", venue: "Churchill's Pub", genres: ["rock", "indie"] },
  // Namesake guards: expect no famous-act video.
  { name: "Genesis", venue: "Churchill's Pub", genres: ["hardcore", "punk"], namesake: true },
  { name: "Phoenix", venue: "Culture Room", genres: ["metal"], city: "Fort Lauderdale", namesake: true },
];

export function slug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function testContexts(date: string): (ArtistContext & { namesake: boolean })[] {
  return TEST_ACTS.map((a) => ({
    id: slug(a.name) + (a.namesake ? "-namesake-test" : ""),
    name: a.name,
    namesake: a.namesake ?? false,
    shows: [{ venue: a.venue, date, title: null, genres: a.genres, city: a.city }],
  }));
}
