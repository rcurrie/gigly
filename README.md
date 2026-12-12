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
