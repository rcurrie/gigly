// Gigly: loads the published JSON, then filters and ranks shows in the browser.
// Mobile first: a "when" switcher and a Filters button live in a bar at the
// bottom of the screen (thumb reach); on wide screens the same bar sits at the top.
import type { Artist } from "../shared/schema.ts";
import { renderCard, esc } from "./card.ts";
import { CITIES, type City } from "./config.ts";
import { loadArtists, loadEvents } from "./data.ts";
import { emptyFilters, hasVideo, isUpcoming, matches, type Filters, type When } from "./filters.ts";
import { maybeShowIosHint, registerServiceWorker, wireInstallButton } from "./pwa.ts";
import { rank, type Show } from "./rank.ts";
import { addDays, fullDate, hoursUntil, localNow, updatedLabel, weekendRange, type LocalNow } from "./time.ts";
import "./style.css";

registerServiceWorker();

const app = document.querySelector<HTMLDivElement>("#app")!;

// The city in ?city=<id> if it's open, else the first enabled city.
function pickCity(): City {
  const want = new URLSearchParams(location.search).get("city");
  const open = CITIES.filter((c) => c.enabled);
  return open.find((c) => c.id === want) ?? open[0]!;
}
const city = pickCity();
document.title = `Gigly · Live music in ${city.name} this week`;

// Open cities are normal buttons; coming-soon ones are aria-disabled and out of
// the tab order, but still take a tap so they can say "Coming soon".
const cityButtons = () =>
  CITIES.map((c) =>
    c.enabled
      ? `<button class="city" data-city="${esc(c.id)}" aria-pressed="${c.id === city.id}">${esc(c.name)}</button>`
      : `<button class="city city--soon" data-city-soon="${esc(c.name)}" aria-disabled="true" tabindex="-1">${esc(c.name)} <span class="city__soon">Soon</span></button>`,
  ).join("");

let toastTimer = 0;
function flash(text: string) {
  let el = document.querySelector<HTMLElement>(".toast--flash");
  if (!el) {
    el = document.createElement("div");
    el.className = "toast toast--flash";
    el.setAttribute("role", "status");
    document.body.append(el);
  }
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), 2200);
}

const WHEN: [When, string][] = [
  ["tonight", "Tonight"],
  ["weekend", "Weekend"],
  ["week", "7 days"],
  ["all", "All"],
];
type Toggle = "local" | "hasVideo" | "cheap";
const TOGGLES: [Toggle, string][] = [
  ["local", "★ Local acts"],
  ["hasVideo", "▶ Has video"],
  ["cheap", "Free / under $20"],
];

function count<T>(items: T[], key: (t: T) => string[]): [string, number][] {
  const m = new Map<string, number>();
  for (const t of items) for (const k of key(t)) m.set(k, (m.get(k) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function stamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "earlier";
  return d.toLocaleString("en-US", { timeZone: city.timezone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

// Tonight is split by what matters at the door: what's on, what's next, what's later.
function tonightGroups(list: Show[], now: LocalNow): [string, Show[]][] {
  const groups: Record<string, Show[]> = { "On now": [], "Starting soon": [], "Later tonight": [], "Time TBA": [] };
  for (const s of list) {
    if (!s.event.time) groups["Time TBA"]!.push(s);
    else {
      const h = hoursUntil(s.event.date, s.event.time, now);
      groups[h <= 0 ? "On now" : h <= 2 ? "Starting soon" : "Later tonight"]!.push(s);
    }
  }
  const byStart = (a: Show, b: Show) => (a.event.time ?? "").localeCompare(b.event.time ?? "");
  for (const k of ["On now", "Starting soon", "Later tonight"]) groups[k]!.sort(byStart); // stable: rank breaks ties
  return Object.entries(groups).filter(([, v]) => v.length);
}

function viewTitle(when: When, now: LocalNow): [string, string] {
  if (when === "tonight") return ["Tonight", fullDate(now.date)];
  if (when === "weekend") {
    const [from, to] = weekendRange(now);
    return ["This weekend", from === to ? fullDate(from) : `${fullDate(from)} – ${fullDate(to)}`];
  }
  if (when === "week") return ["Next 7 days", `${fullDate(now.date)} – ${fullDate(addDays(now.date, 6))}`];
  return ["All upcoming", city.area];
}

async function start() {
  app.innerHTML = `<p class="status"><span class="status__logo">Gigly<span class="logo__dot">.</span></span>Loading tonight's shows…</p>`;
  let shows: Show[];
  let generatedAt: string;
  let fromCache: boolean;
  try {
    const [ev, ar] = await Promise.all([loadEvents(city.id), loadArtists().catch((): { artists: Record<string, Artist> } => ({ artists: {} }))]);
    generatedAt = ev.generatedAt;
    fromCache = ev.fromCache;
    shows = ev.events.map((event) => ({ event, artist: ar.artists[event.artistId] ?? null }));
  } catch (err) {
    console.error(err);
    app.innerHTML = `<div class="status"><p>${navigator.onLine ? "Couldn't load the listings." : "You're offline and there's no saved copy yet."}</p><button class="btn" onclick="location.reload()">Try again</button></div>`;
    return;
  }

  const now = localNow(city.timezone);
  const upcoming = shows.filter((s) => isUpcoming(s, now));
  const genres = count(upcoming, (s) => s.event.genres);
  const hoods = count(upcoming, (s) => [s.event.neighborhood ?? "Other"]).sort((a, b) => Number(a[0] === "Other") - Number(b[0] === "Other"));
  const f: Filters = emptyFilters();
  // Open on Tonight when there's anything left tonight; otherwise the full list.
  f.when = upcoming.some((s) => matches(s, { ...emptyFilters(), when: "tonight" }, now)) ? "tonight" : "all";

  app.innerHTML = `
    <header class="top">
      <div class="top__inner">
        <div class="brand">
          <span class="logo">Gigly<span class="logo__dot">.</span></span>
          <span class="tagline">Every live show in ${esc(city.name)} this week</span>
        </div>
        <nav class="cities" aria-label="City">${cityButtons()}</nav>
        <button class="install btn btn--ghost" hidden>Install</button>
      </div>
    </header>
    <nav class="dock" aria-label="Filters">
      <div class="dock__inner">
        <div class="seg" role="group" aria-label="When">
          ${WHEN.map(([k, label]) => `<button class="seg__btn" data-when="${k}"><span>${label}</span><small data-when-count="${k}"></small></button>`).join("")}
        </div>
        <button class="filter-btn" data-open-filters aria-haspopup="dialog">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
          <span class="filter-btn__label">Filters</span><span class="filter-btn__count" hidden></span>
        </button>
      </div>
    </nav>
    <div class="notice" role="status" ${fromCache ? "" : "hidden"}>
      <span class="notice__dot"></span>
      <span class="notice__text">Offline, showing data from ${esc(stamp(generatedAt))}</span>
      <button class="notice__retry" onclick="location.reload()">Retry</button>
    </div>
    <main>
      <div class="headline">
        <h1 class="headline__title"></h1>
        <p class="headline__sub"></p>
      </div>
      <p class="results" aria-live="polite"></p>
      <section class="grid"></section>
      <footer class="foot">
        Updated ${esc(updatedLabel(generatedAt, city.timezone))}. Listings gathered from venue and listing sites with Tavily and Claude. Every card links to its source.
      </footer>
    </main>
    <dialog class="sheet" aria-label="Filters">
      <form method="dialog" class="sheet__inner">
        <div class="sheet__grab" aria-hidden="true"></div>
        <header class="sheet__head">
          <h2>Filters</h2>
          <button class="sheet__x" value="close" aria-label="Close filters">×</button>
        </header>
        <div class="sheet__body">
          <section>
            <h3>Show only</h3>
            <div class="wrap">${TOGGLES.map(([k, label]) => `<button type="button" class="chip chip--toggle" data-toggle="${k}">${label}</button>`).join("")}</div>
          </section>
          ${
            hoods.length > 1
              ? `<section><h3>Neighborhood</h3><div class="wrap">
                  <button type="button" class="chip" data-hood="">Anywhere</button>
                  ${hoods.map(([h, n]) => `<button type="button" class="chip" data-hood="${esc(h)}">${esc(h)} <small>${n}</small></button>`).join("")}
                </div></section>`
              : ""
          }
          ${
            genres.length
              ? `<section><h3>Genre</h3><div class="wrap">
                  ${genres.map(([g, n]) => `<button type="button" class="chip chip--genre" data-genre="${esc(g)}">${esc(g)} <small>${n}</small></button>`).join("")}
                </div></section>`
              : ""
          }
        </div>
        <footer class="sheet__foot">
          <button type="button" class="btn btn--ghost" data-clear>Clear</button>
          <button class="btn sheet__done" value="done"></button>
        </footer>
      </form>
    </dialog>`;

  const grid = app.querySelector<HTMLElement>(".grid")!;
  const results = app.querySelector<HTMLElement>(".results")!;
  const sheet = app.querySelector<HTMLDialogElement>(".sheet")!;
  const notice = app.querySelector<HTMLElement>(".notice")!;

  wireInstallButton(app.querySelector<HTMLButtonElement>(".install")!);
  maybeShowIosHint(app);

  const activeFilters = () => f.genres.size + (f.neighborhood ? 1 : 0) + (f.cheap ? 1 : 0) + (f.hasVideo ? 1 : 0) + (f.local ? 1 : 0);

  function render() {
    const list = rank(
      upcoming.filter((s) => matches(s, f, now)),
      now,
    );
    const pressed = (sel: string, on: (el: HTMLElement) => boolean) =>
      app.querySelectorAll<HTMLElement>(sel).forEach((b) => b.setAttribute("aria-pressed", String(on(b))));
    pressed("[data-when]", (b) => b.dataset.when === f.when);
    pressed("[data-genre]", (b) => f.genres.has(b.dataset.genre!));
    pressed("[data-toggle]", (b) => f[b.dataset.toggle as Toggle]);
    pressed("[data-hood]", (b) => (b.dataset.hood || null) === f.neighborhood);
    for (const [k] of WHEN) {
      const n = upcoming.filter((s) => matches(s, { ...f, when: k }, now)).length;
      app.querySelector(`[data-when-count="${k}"]`)!.textContent = String(n);
    }
    const active = activeFilters();
    const badge = app.querySelector<HTMLElement>(".filter-btn__count")!;
    badge.hidden = !active;
    badge.textContent = String(active);
    app.querySelector(".sheet__done")!.textContent = list.length ? `Show ${plural(list.length, "show")}` : "No matches";

    const [title, sub] = viewTitle(f.when, now);
    app.querySelector(".headline__title")!.textContent = title;
    app.querySelector(".headline__sub")!.textContent = sub;

    const videos = list.filter(hasVideo).length;
    results.innerHTML = list.length
      ? `${plural(list.length, "show")}${videos ? ` · ${videos} with video` : ""}${active ? ` · <button class="link" data-clear>clear filters</button>` : ""}`
      : "";

    grid.classList.toggle("grid--tonight", f.when === "tonight");
    if (!list.length) {
      const tonightEmpty = f.when === "tonight" && !active;
      grid.innerHTML = `<div class="empty">
        <p>${tonightEmpty ? "Nothing else listed for tonight." : "No shows match those filters."}</p>
        ${tonightEmpty ? `<button class="btn" data-when="week">See the next 7 days</button>` : `<button class="btn" data-clear>Clear filters</button>`}
      </div>`;
    } else if (f.when === "tonight") {
      grid.innerHTML = tonightGroups(list, now)
        .map(([name, items]) => `<h2 class="group">${esc(name)} <small>${items.length}</small></h2>${items.map((s) => renderCard(s, now)).join("")}`)
        .join("");
    } else {
      grid.innerHTML = list.map((s) => renderCard(s, now)).join("");
    }
  }

  app.addEventListener("click", (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("button");
    if (!el) return;
    if (el.dataset.citySoon) {
      flash(`Coming soon to ${el.dataset.citySoon}`);
      return;
    } else if (el.dataset.city) {
      // Only one city is open today; another open city loads as its own page.
      if (el.dataset.city !== city.id) location.search = `?city=${encodeURIComponent(el.dataset.city)}`;
      return;
    } else if (el.dataset.when) {
      f.when = el.dataset.when as When;
      scrollTo({ top: 0 });
    } else if (el.dataset.genre) {
      const g = el.dataset.genre;
      f.genres.has(g) ? f.genres.delete(g) : f.genres.add(g);
    } else if (el.dataset.toggle) {
      const k = el.dataset.toggle as Toggle;
      f[k] = !f[k];
    } else if (el.dataset.hood !== undefined) {
      f.neighborhood = el.dataset.hood || null;
    } else if ("clear" in el.dataset) {
      Object.assign(f, { ...emptyFilters(), when: f.when });
    } else if ("openFilters" in el.dataset) {
      sheet.showModal();
      return;
    } else if (el.dataset.embed) {
      // Load the player only when asked: no third-party iframes until a click.
      const frame = document.createElement("iframe");
      frame.src = el.dataset.embed;
      frame.title = el.getAttribute("aria-label") ?? "Video";
      frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      frame.allowFullscreen = true;
      frame.className = "media media--playing";
      el.closest(".card")?.classList.add("card--playing");
      el.replaceWith(frame);
      return;
    } else return;
    render();
  });

  // Tap the dimmed backdrop to close the sheet.
  sheet.addEventListener("click", (ev) => {
    if (ev.target === sheet) sheet.close();
  });

  const showOffline = () => {
    notice.hidden = false;
    notice.querySelector(".notice__text")!.textContent = fromCache
      ? `Offline, showing data from ${stamp(generatedAt)}`
      : "You're offline. This list still works; videos and tickets need a connection.";
  };
  addEventListener("offline", showOffline);
  addEventListener("online", () => {
    if (!fromCache) notice.hidden = true;
  });

  render();
}

start();
