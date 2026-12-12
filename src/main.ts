// Gigly: loads the published JSON, then filters and ranks shows in the browser.
import type { Artist } from "../shared/schema.ts";
import { renderCard, esc } from "./card.ts";
import { METRO } from "./config.ts";
import { loadArtists, loadEvents } from "./data.ts";
import { emptyFilters, hasVideo, isUpcoming, matches, type Filters, type When } from "./filters.ts";
import { rank, type Show } from "./rank.ts";
import { localNow, updatedLabel } from "./time.ts";
import "./style.css";

const app = document.querySelector<HTMLDivElement>("#app")!;

const WHEN: [When, string][] = [
  ["all", "All upcoming"],
  ["tonight", "Tonight"],
  ["weekend", "This weekend"],
  ["week", "Next 7 days"],
];

function count<T>(items: T[], key: (t: T) => string[]): [string, number][] {
  const m = new Map<string, number>();
  for (const t of items) for (const k of key(t)) m.set(k, (m.get(k) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

async function start() {
  app.innerHTML = `<p class="status">Loading this week's shows…</p>`;
  let shows: Show[];
  let generatedAt: string;
  try {
    const [ev, ar] = await Promise.all([loadEvents(METRO), loadArtists().catch((): { artists: Record<string, Artist> } => ({ artists: {} }))]);
    generatedAt = ev.generatedAt;
    shows = ev.events.map((event) => ({ event, artist: ar.artists[event.artistId] ?? null }));
  } catch (err) {
    console.error(err);
    app.innerHTML = `<p class="status">Couldn't load the listings. Try again in a minute.</p>`;
    return;
  }

  const now = localNow();
  const upcoming = shows.filter((s) => isUpcoming(s, now));
  const genres = count(upcoming, (s) => s.event.genres);
  const hoods = count(upcoming, (s) => [s.event.neighborhood ?? "Other"]);
  const f: Filters = emptyFilters();

  app.innerHTML = `
    <header class="hero">
      <div class="hero__inner">
        <h1 class="logo">Gigly<span class="logo__dot">.</span></h1>
        <p class="tagline">Every live show in Miami this week</p>
        <p class="meta"><strong>${upcoming.length}</strong> shows · updated ${esc(updatedLabel(generatedAt))}</p>
      </div>
    </header>
    <nav class="filters" aria-label="Filters">
      <div class="row" role="group" aria-label="When">
        ${WHEN.map(([k, label]) => `<button class="chip chip--when" data-when="${k}">${label}</button>`).join("")}
      </div>
      <div class="row">
        <button class="chip chip--toggle" data-toggle="local">★ Local acts</button>
        <button class="chip chip--toggle" data-toggle="hasVideo">▶ Has video</button>
        <button class="chip chip--toggle" data-toggle="cheap">Free / under $20</button>
        ${
          hoods.length > 1
            ? `<label class="select"><span class="sr">Neighborhood</span>
                <select data-hood>
                  <option value="">All neighborhoods</option>
                  ${hoods.map(([h, n]) => `<option value="${esc(h)}">${esc(h)} (${n})</option>`).join("")}
                </select></label>`
            : ""
        }
      </div>
      ${
        genres.length
          ? `<div class="row row--genres" role="group" aria-label="Genres">
              ${genres.map(([g]) => `<button class="chip chip--genre" data-genre="${esc(g)}">${esc(g)}</button>`).join("")}
            </div>`
          : ""
      }
    </nav>
    <main>
      <p class="results" aria-live="polite"></p>
      <section class="grid"></section>
    </main>
    <footer class="foot">
      Listings gathered from venue and listing sites with Tavily and Claude. Every card links to its source.
    </footer>`;

  const grid = app.querySelector<HTMLElement>(".grid")!;
  const results = app.querySelector<HTMLElement>(".results")!;

  function render() {
    const list = rank(
      upcoming.filter((s) => matches(s, f, now)),
      now,
    );
    app.querySelectorAll<HTMLButtonElement>("[data-when]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.when === f.when)));
    app.querySelectorAll<HTMLButtonElement>("[data-genre]").forEach((b) => b.setAttribute("aria-pressed", String(f.genres.has(b.dataset.genre!))));
    app.querySelectorAll<HTMLButtonElement>("[data-toggle]").forEach((b) => b.setAttribute("aria-pressed", String(f[b.dataset.toggle as "local" | "hasVideo" | "cheap"])));
    const videos = list.filter(hasVideo).length;
    results.textContent = list.length
      ? `${list.length} show${list.length === 1 ? "" : "s"}${videos ? ` · ${videos} with video` : ""}`
      : "";
    grid.innerHTML = list.length
      ? list.map((s) => renderCard(s, now)).join("")
      : `<div class="empty"><p>No shows match those filters.</p><button class="btn" data-clear>Clear filters</button></div>`;
  }

  app.addEventListener("click", (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("button");
    if (!el) return;
    if (el.dataset.when) f.when = el.dataset.when as When;
    else if (el.dataset.genre) {
      const g = el.dataset.genre;
      f.genres.has(g) ? f.genres.delete(g) : f.genres.add(g);
    } else if (el.dataset.toggle) {
      const k = el.dataset.toggle as "local" | "hasVideo" | "cheap";
      f[k] = !f[k];
    } else if ("clear" in el.dataset) {
      Object.assign(f, emptyFilters());
      const hood = app.querySelector<HTMLSelectElement>("[data-hood]");
      if (hood) hood.value = "";
    } else if (el.dataset.embed) {
      // Load the player only when asked: no third-party iframes until a click.
      const frame = document.createElement("iframe");
      frame.src = el.dataset.embed;
      frame.title = el.getAttribute("aria-label") ?? "Video";
      frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      frame.allowFullscreen = true;
      frame.className = "media media--playing";
      el.replaceWith(frame);
      return;
    } else return;
    render();
  });

  app.querySelector<HTMLSelectElement>("[data-hood]")?.addEventListener("change", (ev) => {
    f.neighborhood = (ev.target as HTMLSelectElement).value || null;
    render();
  });

  render();
}

start();
