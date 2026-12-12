// Page-level settings. One place to change the repo or the cities.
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
  /** IANA zone of the city's listings: "tonight", "on now" and dates use it, never the viewer's. */
  timezone: string;
  enabled: boolean;
}
export const CITIES: City[] = [
  { id: "miami", name: "Miami", area: "Miami & Fort Lauderdale", timezone: "America/New_York", enabled: true },
  { id: "austin", name: "Austin", area: "Austin", timezone: "America/Chicago", enabled: false },
  { id: "nashville", name: "Nashville", area: "Nashville", timezone: "America/Chicago", enabled: false },
  { id: "boulder", name: "Boulder", area: "Boulder", timezone: "America/Denver", enabled: false },
];

// Hide a show this long after its listed start (shows with no time stay up all day).
export const HIDE_AFTER_START_HOURS = 3;
