// Page-level settings. One place to change the repo, cities or timezone.
export const REPO_URL = "https://github.com/rcurrie/gigly";

// The city buttons at the top. `id` is the metro folder: the page loads
// data/<id>/events.json. To open a city, publish its events.json and set
// enabled: true. Disabled cities show as "Soon" and load nothing.
export interface City {
  id: string;
  /** Short name for the button and the tagline ("Every live show in Miami this week"). */
  name: string;
  /** Area the listings cover, shown under "All upcoming". */
  area: string;
  enabled: boolean;
}
export const CITIES: City[] = [
  { id: "miami", name: "Miami", area: "Miami & Fort Lauderdale", enabled: true },
  { id: "austin", name: "Austin", area: "Austin", enabled: false },
  { id: "nashville", name: "Nashville", area: "Nashville", enabled: false },
  { id: "boulder", name: "Boulder", area: "Boulder", enabled: false },
];

// Dates and times are shown in this zone. Every enabled city is Eastern today;
// a city in another zone needs this to become per-city (see src/time.ts).
export const TIMEZONE = "America/New_York";
// Hide a show this long after its listed start (shows with no time stay up all day).
export const HIDE_AFTER_START_HOURS = 3;
