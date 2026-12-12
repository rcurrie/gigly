export interface Metro {
  id: string;
  name: string;
  timezone: string;
  /** Counties whose venues count as this metro; venues elsewhere are dropped. */
  counties: string[];
  neighborhoods: string[];
}

export const METROS: Record<string, Metro> = {
  miami: {
    id: "miami",
    name: "Miami & Fort Lauderdale",
    timezone: "America/New_York",
    counties: ["Miami-Dade", "Broward"],
    neighborhoods: [
      "Wynwood",
      "Little Havana",
      "Little Haiti",
      "Downtown",
      "Brickell",
      "Miami Beach",
      "Coconut Grove",
      "North Miami",
      "Fort Lauderdale",
      "Other",
    ],
  },
};

export function slugify(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
