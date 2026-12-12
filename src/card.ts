// One event card as an HTML string. Every value from the data is escaped, and
// only http(s) URLs become links.
import type { Artist, Video } from "../shared/schema.ts";
import { REPO_URL } from "./config.ts";
import type { Show } from "./rank.ts";
import { dayLabel, fullDate, hoursUntil, timeLabel, type LocalNow } from "./time.ts";

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function safeUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

function hostOf(u: string): string {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
}

export function youtubeId(v: Video): string | null {
  for (const u of [v.url, v.embedUrl]) {
    if (!u) continue;
    const m = /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/)([\w-]{11})/.exec(u);
    if (m) return m[1]!;
  }
  return null;
}

/** Touch-first devices (phones, tablets) open YouTube in its app instead of an embedded player. */
export function opensInApp(): boolean {
  return typeof matchMedia === "function" && matchMedia("(hover: none) and (pointer: coarse)").matches;
}

// The iframe src loaded on click (null = can't embed, link out instead).
// youtube.com (not youtube-nocookie.com) so a signed-in YouTube Premium viewer
// gets no ads; the player only loads after a tap, so nothing loads before that.
export function embedSrc(v: Video): string | null {
  const id = v.platform === "youtube" ? youtubeId(v) : null;
  if (id) return `https://www.youtube.com/embed/${id}?autoplay=1&rel=0`;
  return safeUrl(v.embedUrl);
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((w) => /^[\p{L}\p{N}]/u.test(w) && !/^(and|the|of|&)$/i.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

// Stable hue per artist so placeholders don't all look the same.
function hueOf(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

function media(show: Show): string {
  const { event, artist } = show;
  const video = artist && artist.identity !== "none" ? artist.video : null;
  const hue = hueOf(event.artistId);
  if (!video) {
    return `<div class="media media--empty" style="--h:${hue}">
      <span class="media__initials">${esc(initials(event.artist) || "♪")}</span>
      <span class="media__note">No video yet</span>
    </div>`;
  }
  const id = video.platform === "youtube" ? youtubeId(video) : null;
  const src = embedSrc(video);
  const watch = safeUrl(video.url);
  const thumb = id ? `<img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="" loading="lazy" />` : "";
  const badge =
    artist!.identity === "unverified"
      ? `<span class="badge badge--warn" title="We found this video but aren't sure it's the same act">Possible match</span>`
      : "";
  // Phones and tablets: open YouTube in its app (a universal link), where the
  // viewer is signed in. Safari blocks the sign-in inside an embedded player,
  // so YouTube Premium viewers would get ads there.
  if (id && opensInApp()) {
    return `<a class="media media--video media--app" style="--h:${hue}" href="https://www.youtube.com/watch?v=${id}"
      target="_blank" rel="noopener" aria-label="Watch in the YouTube app: ${esc(video.title)}">
      ${thumb}<span class="media__play" aria-hidden="true"></span>
      <span class="media__label">${esc(video.title)}</span>${badge}
    </a>`;
  }
  if (!src) {
    return `<a class="media media--link" style="--h:${hue}" href="${esc(watch ?? "#")}" target="_blank" rel="noopener">
      ${thumb}<span class="media__play" aria-hidden="true">↗</span>
      <span class="media__label">Watch on ${esc(video.platform)}</span>${badge}
    </a>`;
  }
  return `<button class="media media--video" style="--h:${hue}" data-embed="${esc(src)}"
      aria-label="Play video: ${esc(video.title)}">
      ${thumb}<span class="media__play" aria-hidden="true"></span>
      <span class="media__label">${esc(video.title)}</span>${badge}
    </button>`;
}

function price(show: Show): string | null {
  const e = show.event;
  if (e.isFree) return "Free";
  if (e.priceText) return e.priceText;
  if (e.priceMin !== null) return `From $${e.priceMin}`;
  return null;
}

function wrongVideoUrl(show: Show, artist: Artist): string {
  const title = `Wrong video: ${artist.name}`;
  const body = [
    `**Artist:** ${artist.name} (\`${artist.id}\`)`,
    `**Show:** ${show.event.venue}, ${show.event.date}`,
    `**Video shown:** ${artist.video?.url ?? "none"}`,
    "",
    "The right video (if you know it):",
    "",
  ].join("\n");
  return `${REPO_URL}/issues/new?${new URLSearchParams({ title, body, labels: "wrong-video" })}`;
}

// Google Maps search for the venue (we have no street addresses, so search by name).
function mapUrl(e: Show["event"]): string {
  const q = [e.venue, e.neighborhood, "FL"].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

// Tonight only: "in 40 min", "on now", "started 1h ago".
function relativeStart(e: Show["event"], now: LocalNow): string | null {
  if (!e.time) return null;
  const mins = Math.round(hoursUntil(e.date, e.time, now) * 60);
  if (mins > 0) return mins < 60 ? `in ${mins} min` : mins < 180 ? `in ${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ""}` : null;
  return mins > -15 ? "starting now" : "on now";
}

export function renderCard(show: Show, now: LocalNow): string {
  const { event: e, artist: a } = show;
  const day = dayLabel(e.date, now);
  const tonight = day === "Tonight";
  const time = timeLabel(e.time);
  const rel = tonight ? relativeStart(e, now) : null;
  const p = price(show);
  const ticket = safeUrl(e.ticketUrl);
  const source = safeUrl(e.sourceUrl);
  const tags = [...e.genres.filter((g) => g !== "other").map((g) => `<li class="tag tag--genre">${esc(g)}</li>`), ...e.moods.map((m) => `<li class="tag">${esc(m)}</li>`)];
  const from: string[] = [];
  if (a?.isLocal) from.push(`<span class="badge badge--local">Local act</span>`);
  if (a?.hometown) from.push(`<span class="hometown">from ${esc(a.hometown)}</span>`);

  return `<article class="card${tonight ? " card--tonight" : ""}">
    ${media(show)}
    <div class="card__head">
      <div class="when">
        <span class="when__day">${esc(day)}</span>
        ${time ? `<span class="when__time">${esc(time)}</span>` : `<span class="when__time when__time--tba">time TBA</span>`}
        ${rel ? `<span class="when__rel${rel.startsWith("in") ? "" : " when__rel--live"}">${esc(rel)}</span>` : ""}
        ${tonight ? "" : `<span class="when__date">${esc(fullDate(e.date))}</span>`}
      </div>
      <h3 class="artist">${esc(e.artist)}</h3>
      ${e.title && e.title !== e.artist ? `<p class="title">${esc(e.title)}</p>` : ""}
      <p class="venue">${esc(e.venue)}${e.neighborhood ? ` <span class="hood">· ${esc(e.neighborhood)}</span>` : ""}</p>
    </div>
    <div class="card__more">
      ${from.length ? `<p class="from">${from.join(" ")}</p>` : ""}
      ${a?.soundsLike ? `<p class="sounds">${esc(a.soundsLike)}</p>` : ""}
      ${tags.length ? `<ul class="tags">${tags.join("")}</ul>` : ""}
      <div class="card__foot">
        <span class="price">${p ? esc(p) : `<span class="muted">Price not listed</span>`}</span>
        <span class="actions">
          <a class="btn btn--ghost" href="${esc(mapUrl(e))}" target="_blank" rel="noopener" aria-label="Map: ${esc(e.venue)}">Map</a>
          ${ticket ? `<a class="btn" href="${esc(ticket)}" target="_blank" rel="noopener">Tickets</a>` : ""}
        </span>
      </div>
      <p class="provenance">
        <span>${source ? `Source: <a href="${esc(source)}" target="_blank" rel="noopener">${esc(e.sourceName || hostOf(source))}</a>` : `Source: ${esc(e.sourceName)}`}</span>
        ${a?.video && a.identity !== "none" ? `<a class="wrong" href="${esc(wrongVideoUrl(show, a))}" target="_blank" rel="noopener">wrong video?</a>` : ""}
      </p>
    </div>
  </article>`;
}
