# Deploying to GitHub Pages

The site is static: GitHub Actions runs the pipeline once a week (early
Wednesday morning, US Eastern, so listings are fresh for the weekend), commits the new
JSON under `public/data/`, builds with Vite and publishes `dist/` to Pages.
There is no server.

| Workflow | When | What |
|---|---|---|
| `.github/workflows/pipeline.yml` | Wednesdays 10:17 UTC (5:17 am EST / 6:17 am EDT), or by hand | `npm run pipeline -- <metro>`, commits `public/data/` as `github-actions[bot]`, then calls `deploy.yml` |
| `.github/workflows/deploy.yml` | push to `main` touching the site or data, by hand, or called by the pipeline | `npm run build` with `VITE_BASE=/<repo>/`, then `actions/deploy-pages` |

The pipeline calls deploy directly because a push made with the built-in
`GITHUB_TOKEN` does not trigger other workflows.

## Status (Dec 12, 2026)

Repo: https://github.com/rcurrie/gigly (public). Pages (source: GitHub Actions)
is live at https://rcurrie.github.io/gigly/. Steps 1–4 below are done: both
secrets were set on Dec 12. Step 5 (first pipeline run on GitHub) is still
open; until then the site shows the committed data, and the first scheduled run
is the next Wednesday after this schedule reaches `main`.

## One-time setup

1. Create the repo on GitHub (public, so Actions minutes are free), e.g. `gigly`:

   ```bash
   gh repo create gigly --public --source . --remote origin
   ```

2. Push `main`:

   ```bash
   git push -u origin main
   ```

3. Add the two secrets (each command prompts for the value, so it never lands in shell history):

   ```bash
   gh secret set ANTHROPIC_API_KEY
   ```

   ```bash
   gh secret set TAVILY_API_KEY
   ```

4. Enable Pages with source **GitHub Actions**: repo Settings → Pages → Build and
   deployment → Source: GitHub Actions. Or:

   ```bash
   gh api -X POST repos/{owner}/gigly/pages -f build_type=workflow
   ```

5. Run the pipeline once by hand (Actions → pipeline → Run workflow), or:

   ```bash
   gh workflow run pipeline.yml -f metro=miami
   ```

   When it finishes the site is at `https://<owner>.github.io/gigly/`. The
   `deploy` job's summary shows the URL.

The push in step 2 also starts `deploy.yml`; if Pages was not enabled yet that
run fails. Re-run it after step 4, or just let step 5 deploy.

## Notes

- **Base path.** `vite.config.ts` reads `VITE_BASE`; the deploy workflow sets it
  to `/<repo>/` from the repo name (or `/` for a `<owner>.github.io` repo).
  Renaming the repo needs no change.
- **Adding a metro.** Add it to the `metro` choice list in `pipeline.yml`. The
  schedule refreshes only `miami`; for more metros, add a step or a matrix.
- **The `.cache/` folder** (raw Tavily and Claude responses) is kept between
  runs with `actions/cache` so artist lookups and site maps are not paid for
  again within a week. GitHub evicts caches unused for 7 days, so a weekly
  run often starts cold; that costs next to nothing (see
  `docs/cloud-pipeline.md`). It is never committed or deployed. Note that
  GitHub Actions caches can be read by workflows in pull requests, including from forks, so the raw page
  text is private from the public site but not secret.
- **Scheduled runs pause** after 60 days without repository activity on public
  repos; the weekly data commit normally counts as activity. If it stops, re-enable
  it from the Actions tab.
- **Concurrency.** Two pipeline runs never overlap (the second waits); Pages
  deploys are serialised in their own group.

## Monthly cost (rough)

About 4.3 runs a month. Details and the per-model table are in
`docs/cloud-pipeline.md` and `docs/costs.md`.

- **GitHub Actions and Pages:** free for a public repo. A run takes a few
  minutes (up to about 30 with a slow batch).
- **Claude:** with the current settings (`EVENTS_MODEL` and `ARTISTS_MODEL`
  set to `claude-haiku-5-5`, `EVENTS_BATCH=1`), about **$0.40 a month** for Miami.
  Sonnet events (batch) would be about $3; Opus direct for both stages about $19.
- **Tavily:** about 450 credits a month (about 100 per run), inside the 1,000 free.

Real figures depend on how many sources each metro has; each run's summary
page shows its Tavily credits and Claude tokens.
