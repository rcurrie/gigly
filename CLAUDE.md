# Gigly

Hackathon prototype (Main Street track): every live show in Miami & Fort Lauderdale this week, with a one-click video of each act. Small venues and local artists get the reach big promoters buy.

## How it works

No backend. A pipeline (Node + TypeScript, run with `tsx`) calls Tavily and Claude, then writes static JSON into `public/data/`. Vite serves the page and that JSON, and `vite build` copies both into `dist/` for GitHub Pages. The browser does all filtering and ranking.

```
public/data/<metro>/sources.json   hand-picked listing pages + which Tavily method works on each
public/data/<metro>/events.json    shows (rebuilt daily)
public/data/artists.json           performer cache, shared across metros (only new artists are looked up)
.cache/                            private raw Tavily/Claude responses (gitignored, never published)
```

## Commands

- `npm run dev`: the page at http://localhost:5173
- `npm run smoke`: checks the Tavily and Claude keys (one call each)
- `npm run pipeline:events -- miami` / `npm run pipeline:artists -- miami` / `npm run pipeline -- miami`
- `npm run typecheck` and `npm run build`: both must pass before merging

## Rules

- **The data contract is `shared/schema.ts`.** Owned by main. In a stream you may add optional fields; any other change (renames, removals, new required fields) must be called out in your final report so main can coordinate.
- **Stay in your stream's files** (table below). Do not edit another stream's files. If you need a dependency, `npm install` it and say so in your report; `package.json` conflicts are resolved on merge.
- **Use the shared clients** in `pipeline/lib/`: `search`/`extract`/`map` (Tavily, cached) and `structured` (Claude structured output, cached). Don't create other clients.
- **Model:** `claude-haiku-5-5` by default via `pipeline/lib/claude.ts` (override with `PIPELINE_MODEL`, e.g. `claude-opus-5-5`). Don't hardcode another model.
- **Never publish raw page text** in `public/data/`: only facts (artist, venue, date) plus a link to the source.
- **Never invent data.** Every event and video needs a `sourceUrl` from a real Tavily result. Leave unknown fields null.
- **Keys** come from `.env` at the main checkout (a worktree finds it automatically via `pipeline/lib/env.ts`). Never print or commit them.
- **Dates:** listings say "Sat, Dec 12" with no year. Resolve against today in `America/New_York`; the next upcoming match wins.
- Work on your branch, commit there, and don't merge into main yourself. Main merges each stream into the running demo.

## Streams

| Stream | Owns | Delivers |
|---|---|---|
| A · Events | `pipeline/sources.ts`, `pipeline/events.ts`, `pipeline/lib/events-*.ts`, `public/data/*/sources.json`, `public/data/*/events.json` | A real Miami `events.json` for the next 7–14 days from the sources |
| B · Artists | `pipeline/artists.ts`, `pipeline/lib/artists-*.ts`, `public/data/artists.json` | A video + identity check for every `artistId` in `events.json` |
| C · Frontend | `index.html`, `src/**` | The demo page: filters, ranking, cards, click-to-play video |
| D · Deploy | `.github/**`, `vite.config.ts` | GitHub Actions: daily pipeline run + Pages deploy |

Main owns `shared/**`, `pipeline/run.ts`, `pipeline/lib/{env,cache,tavily,claude,io}.ts`, `package.json` and this file.

## What testing Miami showed (Dec 2026)

- Venue sites work best (Churchill's Pub extracts clean dates and genres). Some homepages have no dates (ZeyZey, Ball & Chain): use `map` to find the calendar page.
- Eventbrite and Bandsintown extract almost empty (JavaScript-rendered). Resident Advisor and Revolution Live fail to extract.
- Plain search returns stale roundups from 2022: always pass `timeRange`/`startDate`.
- The Miami New Times concert calendar has real dated events but few per page. stayhappening.com has many but skews to big clubs.
