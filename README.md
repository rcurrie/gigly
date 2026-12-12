# Gigly

![Gigly on desktop: a grid of upcoming shows with click-to-play videos](docs/images/screenshot-desktop.jpg)

<p align="center">
  <img src="docs/images/qr-gigly.png" alt="QR code for https://rcurrie.github.io/gigly/" width="200"><br>
  <sub>Scan to open Gigly on your phone, then use <b>Add to Home Screen</b> to install it.</sub>
</p>

Every live show in Miami & Fort Lauderdale this week, with a one-click video of each act. Small venues and local artists get the reach big promoters buy.

**Live:** https://rcurrie.github.io/gigly/

## How it works

There is no backend. A weekly pipeline (Node + TypeScript) reads hand-picked venue and listing pages with [Tavily](https://tavily.com), uses Claude to pull out the shows (artist, venue, date, genre) and to find and check a video for each act, then writes static JSON into `public/data/`. Vite builds the page, GitHub Actions runs the pipeline every Wednesday morning (fresh listings for the weekend) and publishes the site to GitHub Pages, and the browser does all filtering and ranking.

Every show and video links back to the page it came from. Spot a wrong video? Use the "wrong video?" link on its card.

## Local development

Needs Node 22. Put `ANTHROPIC_API_KEY` and `TAVILY_API_KEY` in `.env` (see `.env.example`); the page itself needs no keys.

```bash
npm install
```

```bash
npm run dev
```

```bash
npm run pipeline -- miami
```

`npm run dev` serves the page at http://localhost:5173. `npm run pipeline -- miami` refreshes `public/data/` (or run `pipeline:events` / `pipeline:artists` separately). `npm run smoke` checks both API keys; `npm run typecheck` and `npm run build` must pass before merging.

See [DEPLOY.md](DEPLOY.md) for the GitHub Actions and Pages setup.

## Costs

One run a week (Wednesdays, about 4.3 a month). Haiku 5.5 numbers are measured. Sonnet and Opus are estimated from a 10-call sample on the same pages. Method and raw numbers are in [docs/costs.md](docs/costs.md).

| Item | Per run | Per month | With `EVENTS_BATCH=1` |
|---|--:|--:|--:|
| Claude, events stage: Haiku 5.5 (measured) | $0.11 | $0.47 | $0.23 |
| Claude, events stage: Sonnet 5.5 (est.) | $1.38 | $5.99 | $2.99 |
| Claude, events stage: Opus 5.5 (est.) | $3.10 | $13.44 | $6.72 |
| Claude, artists stage, ~32 new acts a week: Haiku (measured per act) | $0.03 | $0.15 | n/a |
| Claude, artists stage, ~32 new acts a week: Opus (est.) | $1.38 | $5.97 | n/a |
| Tavily: 20 credits for events + ~83 for new artists (est.) | ~103 credits | ~446 credits: $0, under the free 1,000 ([$0.008/credit above that](https://docs.tavily.com/documentation/api-credits)) | |
| GitHub Actions and Pages (public repo) | $0 | $0 | |

| Option | Headliners | Shows found (in window, same pages) | Local tags and videos | Claude per month | Risk |
|---|---|---|---|--:|---|
| **Haiku for both stages, events in batch** | 1 title used as an act in 26 shows; 12 of 12 spot checks correct | 26 of 26 | Same wrong local tags as Opus; videos for 60% of acts | **~$0.38** | Fewer videos, and a few promo clips; no server-side refusal fallback |
| Sonnet events (batch) + Haiku artists | 2 titles used as acts | 26 of 26 | As Haiku | ~$3.14 | Kept a Key West show before the county fix |
| Opus events (batch) + Haiku artists | 0 titles used as acts | 26 of 26 | As Haiku | ~$6.87 | 18× the cost for about the same list |
| Opus for both stages, no batch (current data) | 0 titles used as acts | 26 of 26 | Videos for 63% of acts; Zandú and Sullivan King still tagged local | ~$19.41 | Cost |

**Recommendation:** run Haiku for both stages with `EVENTS_BATCH=1`. It costs under $0.50 a month and fits inside Tavily's free credits, and on the same pages it found the same shows as Opus. The wrong local tags happen on every model, so they need a prompt fix, not a bigger model.
