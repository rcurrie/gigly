// Turns a URL from a search result into a playable Video, in code (never from the model).
// Channel, playlist, profile and search pages are not videos and return null.
import type { Video } from "../../shared/schema.ts";

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

export function youtubeId(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.split("/")[1] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts[0] === "watch") id = u.searchParams.get("v");
    else if (["shorts", "live", "embed", "v"].includes(parts[0] ?? "")) id = parts[1] ?? null;
  }
  return id && YT_ID.test(id) ? id : null;
}

// soundcloud.com/<user>/<track> or /<user>/sets/<set>; not profiles or their tabs.
const SC_NOT_TRACK = new Set([
  "tracks", "albums", "sets", "reposts", "likes", "followers", "following",
  "popular-tracks", "comments", "spotlight", "toptracks",
]);
const SC_RESERVED_USERS = new Set(["search", "discover", "charts", "stream", "you", "pages", "tags", "stations"]);

export function soundcloudTrack(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.hostname.replace(/^(www\.|m\.)/, "") !== "soundcloud.com") return null;
  const parts = u.pathname.split("/").filter(Boolean);
  if (parts.length < 2 || SC_RESERVED_USERS.has(parts[0]!)) return null;
  if (parts.length === 2 && SC_NOT_TRACK.has(parts[1]!)) return null;
  if (parts.length === 3 && parts[1] !== "sets") return null;
  if (parts.length > 3) return null;
  return `https://soundcloud.com/${parts.join("/")}`;
}

export function bandcampRelease(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (!u.hostname.endsWith(".bandcamp.com")) return null;
  return /^\/(track|album)\/[^/]+\/?$/.test(u.pathname) ? `https://${u.hostname}${u.pathname}` : null;
}

function cleanTitle(title: string): string {
  return title.replace(/\s*[-|]\s*YouTube\s*$/i, "").replace(/\s*\|\s*SoundCloud\s*$/i, "").trim();
}

/** A playable Video for this URL, or null if it is not a single video/track. */
export function toVideo(url: string, title: string): Video | null {
  const yt = youtubeId(url);
  if (yt) {
    return {
      url: `https://www.youtube.com/watch?v=${yt}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${yt}`,
      platform: "youtube",
      title: cleanTitle(title),
    };
  }
  const sc = soundcloudTrack(url);
  if (sc) {
    return {
      url: sc,
      embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(sc)}&auto_play=false&visual=true`,
      platform: "soundcloud",
      title: cleanTitle(title),
    };
  }
  const bc = bandcampRelease(url);
  if (bc) {
    // Bandcamp's player needs numeric album/track ids we don't have: link only.
    return { url: bc, embedUrl: null, platform: "bandcamp", title: cleanTitle(title) };
  }
  return null;
}
