# Gigly

> [!IMPORTANT]
> **Archived.** This project is no longer maintained, and the weekly Wednesday data refresh has been turned off. The listings on the live site are from the last run on December 16, 2026 and will not be updated.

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

**Gigly runs on Claude Haiku 5.5** for both stages: finding shows (in batch mode, at half price) and checking each act's video. The pipeline runs once a week, every Wednesday morning (about 4.3 runs a month). GitHub Actions and Pages are free for a public repo.

| Cities | Tavily credits a month | Tavily cost | Claude Haiku cost | Total a month |
|---|--:|--:|--:|--:|
| 1 (Miami) | ~450 | $0 (free tier) | $0.38 | **$0.38** |
| 10 | ~4,460 | $27.68 | $3.80 | **$31.48** |
| 25 | ~11,150 | $81.20 | $9.50 | **$90.70** |

How these are worked out:

- **Per city, per weekly run:** about 103 Tavily credits (20 to read the listing pages, about 83 to look up some 32 new acts) and about $0.09 of Haiku ($0.054 for events in batch, $0.035 for artists). The Miami numbers are measured; other cities are assumed to be the same size.
- **Tavily:** the first 1,000 credits a month are free, and the account is shared by all cities. Above that, pay-as-you-go is [$0.008 a credit](https://docs.tavily.com/documentation/api-credits). A monthly Tavily plan may bring the 10- and 25-city cost down.
- **Adding a city** costs about 256 credits (~$2) and $0.15 once, to look up every act the first time.
- Touring acts already in `artists.json` from another city aren't looked up again, so more cities should cost a little less than shown.

<details>
<summary>Why Haiku and not Sonnet or Opus</summary>

On the same pages, all three models found the same 26 shows in the two-week window. Haiku costs about 1/18 as much as Opus.

| Model | Event titles wrongly used as acts | Acts with a video | Claude a month, 1 city |
|---|---|---|--:|
| **Haiku 5.5, both stages (current)** | 1 | 60% | **$0.38** |
| Sonnet 5.5 events + Haiku artists | 2 | 60% | $3.14 |
| Opus 5.5 events + Haiku artists | 0 | 60% | $6.87 |
| Opus 5.5, both stages | 0 | 63% | $19.41 |

All models wrongly tag some touring acts as local, so that needs a prompt fix, not a bigger model. To switch the events model, set the `EVENTS_MODEL` repository variable. Method and raw numbers: [docs/costs.md](docs/costs.md).

</details>
