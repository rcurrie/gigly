# Deploying to GitHub Pages

The site is static: GitHub Actions runs the pipeline once a day, commits the new
JSON under `public/data/`, builds with Vite and publishes `dist/` to Pages.
There is no server.

| Workflow | When | What |
|---|---|---|
| `.github/workflows/pipeline.yml` | daily 10:17 UTC (5:17 am Eastern in winter), or by hand | `npm run pipeline -- <metro>`, commits `public/data/` as `github-actions[bot]`, then calls `deploy.yml` |
| `.github/workflows/deploy.yml` | push to `main` touching the site or data, by hand, or called by the pipeline | `npm run build` with `VITE_BASE=/<repo>/`, then `actions/deploy-pages` |

The pipeline calls deploy directly because a push made with the built-in
`GITHUB_TOKEN` does not trigger other workflows.

## Status (Dec 12, 2026)

Repo: https://github.com/rcurrie/gigly (public). Pages (source: GitHub Actions)
is live at https://rcurrie.github.io/gigly/. Steps 1, 2 and 4 below are done.
Steps 3 (secrets) and 5 (first pipeline run) are still open; until the secrets
are set, the scheduled `pipeline` run fails.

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
  again. It is never committed or deployed. Note that GitHub Actions caches can
  be read by workflows in pull requests, including from forks, so the raw page
  text is private from the public site but not secret.
- **Scheduled runs pause** after 60 days without repository activity on public
  repos; the daily data commit normally counts as activity. If it stops, re-enable
  it from the Actions tab.
- **Concurrency.** Two pipeline runs never overlap (the second waits); Pages
  deploys are serialised in their own group.

## Monthly cost (rough)

- **GitHub Actions and Pages:** free for a public repo. A run takes a few
  minutes, so even a private repo stays well inside the free 2,000 minutes.
- **Claude** (default `claude-haiku-5-5`, $0.10 / $0.50 per million input /
  output tokens): assuming a daily run reads about 15 listing pages at ~15k
  tokens each and writes ~3k tokens per page, that is ~225k in + ~45k out ≈
  $0.05/day for events, plus a little for newly seen artists (known ones come
  from `public/data/artists.json`). Roughly **$1–3 a month** for one metro.
  Setting the `PIPELINE_MODEL` repo variable to `claude-opus-5-5` gives higher
  extraction quality at roughly $40–70 a month.
- **Tavily:** priced in credits (1,000 free per month; pay-as-you-go after
  that). A daily run of ~15 extracts plus a few searches and maps is roughly
  30–60 credits, so ~1,000–1,800 credits a month: around the free tier, or
  a few dollars over it. Check current Tavily pricing.

Real figures depend on how many sources each metro has; check the Anthropic
Console usage page and the Tavily dashboard after the first week.
