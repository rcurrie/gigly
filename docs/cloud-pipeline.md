# Running the pipeline in the cloud (GitHub Actions, free tier)

Gigly's data is refreshed once a week, early Wednesday morning US Eastern, by
`.github/workflows/pipeline.yml` on GitHub's free hosted runners, so the
listings are fresh for the weekend. The repo is public, so runner minutes, the
cache and Pages cost nothing. The only bills are Tavily credits and Claude
tokens. Deploying is covered in `DEPLOY.md`. This page covers the weekly run:
when it runs, the limits it has to fit, the settings, the guards, and what it
costs.

## Schedule

Cron `17 10 * * 3`: Wednesdays at 10:17 UTC, which is 5:17 am EST (winter) or
6:17 am EDT (summer). Cron runs in UTC, so the Eastern time moves by an hour
with daylight saving, but stays early Wednesday morning either way. You can
also run it by hand at any time (Actions → pipeline → Run workflow).

- **Event window:** each run keeps shows from today through today + 13 days.
  From a Wednesday that is Wednesday through the Tuesday 13 days later, so it
  covers this weekend (Fri–Sun) and next weekend too. If a run is missed or
  late, last week's file still covers the coming weekend, and the page hides
  past shows. Coverage of the second week is thinner, because many listing pages
  show only the next few shows. The Miami New Times calendar is fetched with
  "next 14 days" to match the window.
- **Cache TTLs:** listings and searches are cached for 12 h, so every weekly run
  fetches fresh ones; the cache only saves a same-day re-run. Site maps and
  artist searches keep for 7 days, Claude artist checks for 30, and the
  pipeline prunes files older than 35 days. Known artists are skipped for 60
  days because of the committed `artists.json`, not the cache.

## The weekly run

1. **Check secrets.** Fails in seconds with an `::error::` if `ANTHROPIC_API_KEY`
   or `TAVILY_API_KEY` is missing. `pipeline/run.ts` repeats the check
   locally.
2. **Restore `.cache/`** (raw Tavily and Claude responses, with TTLs) from the
   newest `pipeline-cache-<metro>-*` entry.
3. **`npm run pipeline -- <metro>`**:
   - Prune cache files older than 35 days. The longest TTL in use is 30 days, for
     artist identity checks.
   - **Events stage:** Tavily, then Claude extraction, then the events guard.
     This stage can run through the Message Batches API.
   - **Artists stage:** only new or stale acts, capped per run.
   - **Cost summary:** goes to the log and to the job summary page.
4. **Save `.cache/`** under a new key, even if the run failed. Whatever was
   fetched has been paid for.
5. **Delete superseded caches**, but only once this run's cache is confirmed
   saved.
6. **Commit `public/data/`** as `github-actions[bot]` and call `deploy.yml`.
   Pushes made with `GITHUB_TOKEN` don't trigger workflows, so the pipeline
   calls deploy directly.

## Free-tier limits and how the design fits them

Checked 2026-12-12.

| Limit | Value | How Gigly handles it |
|---|---|---|
| Hosted-runner minutes, public repo | Free and unmetered (standard runners). Larger runners are billed. [billing][billing] | `ubuntu-latest` only. A run takes about 3–5 min, or up to about 30 with a slow batch. |
| Self-hosted runner platform fee | $0.002/min was announced for 2026-03-01, then postponed. Public-repo hosted usage stays free. [changelog][pricing-2026] | Not used. |
| Job time limit | 6 h per job on hosted runners; `timeout-minutes` defaults to 360. [limits][limits], [syntax][syntax] | `timeout-minutes: 60`. The batch wait is capped at `EVENTS_BATCH_TIMEOUT_MIN` (default 25), and after that the run falls back to direct calls. |
| Cache size | 10 GB per repo, free. Above that, the least recently used entries are evicted (now hourly). Paid overage exists since Nov 2025. [caching][cache], [changelog][cache-10gb] | About 5 MB per metro. Old files are pruned at 35 days, and old keys are deleted after each save, so there's one entry per metro. |
| Unused cache eviction | Entries not accessed for 7 days are removed. This is configurable now; default 7. [caching][cache] | A weekly run sits right at the limit, so it will often start cold. That is accepted rather than adding a mid-week keep-warm job: a cold start costs about 0 Tavily credits today. Listings (12 h) and the dated event prompts are bought fresh every run anyway, no source uses `map-then-extract`, and known artists come from the committed `artists.json`. The most a cold start re-buys is a site map per `map-then-extract` source and the searches for artists whose lookup failed last week (about 3 credits each). If that grows, add a second cron that only runs `actions/cache/restore` mid-week; it costs 0 credits. |
| Cache read scope | Runs on PRs, including from forks, can restore caches from the base branch. [caching][cache] | `.cache/` holds raw third-party page text and model output, never secrets. It is private from the public site but not secret. See `DEPLOY.md`. |
| Schedules | Run on the default branch only. Can be delayed or dropped under load, especially at the top of the hour. [events][events] | Cron is `17 10 * * 3`, off the hour. A missed week means last week's shows stay up. They run through the coming weekend, and the page hides past shows. Re-run by hand if you notice. |
| 60-day inactivity | Public repos have scheduled workflows turned off after 60 days with no repo activity. [disable][disable] | The bot commits `public/data/` every week, because `generatedAt` always changes. Weekly is well inside 60 days; only about 8 failed weeks in a row (no commit) would get the schedule turned off. GitHub doesn't say whether a `GITHUB_TOKEN` commit counts as activity; keep-alive actions rely on it counting. If the schedule does get turned off, GitHub emails a warning first (reported by users, not in the docs). Re-enable it under Actions → pipeline → Enable workflow, or `gh workflow enable pipeline.yml`. |
| `GITHUB_TOKEN` pushes | Don't trigger other workflows, apart from `workflow_dispatch` and `repository_dispatch`. [events][events] | `pipeline.yml` calls `deploy.yml` with `workflow_call`. |
| Job summary | 1 MiB per step. [commands][commands] | The cost summary is about 2 KB. |
| Logs and artifacts | 90 days by default; public repos can set 1–90. Free plan artifact storage is 500 MB. [retention][retention], [limits][limits] | No artifacts. Each run's cost summary stays in the run history for 90 days. |
| Pages | 1 GB site, 100 GB/month soft bandwidth limit, 10-minute deploy timeout. The 10 builds/hour limit doesn't apply to custom Actions workflows. [pages][pages] | The site plus JSON is well under 5 MB. About one deploy a week, plus pushes to `main`. |
| Concurrent jobs | 20 on the Free plan. [limits][limits] | One job at a time (`concurrency: pipeline`). |

[billing]: https://docs.github.com/en/billing/concepts/product-billing/github-actions
[pricing-2026]: https://github.blog/changelog/2025-12-16-coming-soon-simpler-pricing-and-a-better-experience-for-github-actions/
[limits]: https://docs.github.com/en/actions/reference/limits
[syntax]: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax
[cache]: https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching
[cache-10gb]: https://github.blog/changelog/2025-11-20-github-actions-cache-size-can-now-exceed-10-gb-per-repository/
[events]: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows
[disable]: https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows
[commands]: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands
[retention]: https://docs.github.com/en/organizations/managing-organization-settings/configuring-the-retention-period-for-github-actions-artifacts-and-logs-in-your-organization
[pages]: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits

## Settings

Set these as repo **variables**: Settings → Secrets and variables → Actions →
Variables, or `gh variable set NAME --body VALUE`. Leave any of them unset to get
the default.

| Variable | Default | What it does |
|---|---|---|
| `EVENTS_MODEL` | `PIPELINE_MODEL`, else `claude-haiku-5-5` | Model for event extraction, the expensive stage. |
| `ARTISTS_MODEL` | `PIPELINE_MODEL`, else `claude-haiku-5-5` | Model for the artist identity check. |
| `PIPELINE_MODEL` | `claude-haiku-5-5` | Fallback for both stages. Kept so older setups keep working. |
| `EVENTS_BATCH` | off | `1` sends the events stage's uncached Claude calls as one Message Batch, at half price. |
| `EVENTS_BATCH_TIMEOUT_MIN` | `25` | How long to wait for the batch. After that the batch is cancelled and the unfinished calls run directly. |
| `ARTISTS_MAX_LOOKUPS` | `60` | Cap on artist lookups per run. New acts come first, soonest show first. The rest wait for the next run. |
| `MIN_EVENTS_RATIO` | `0.3` | Events guard (see below). |
| `CACHE_MAX_AGE_DAYS` | `35` | Prune age for `.cache/`. This one is not passed through by the workflow, so it only applies to local runs. |

Secrets: `ANTHROPIC_API_KEY`, `TAVILY_API_KEY`.

A manual run can override the events model and batch mode for that run only:

```bash
gh workflow run pipeline.yml -f metro=miami -f events_model=claude-sonnet-5-5 -f events_batch=on
```

## Guards

- **Missing secrets:** the first step fails with a message saying which secret
  is missing.
- **Broken events run:** if the new run finds 0 shows, or fewer than
  `MIN_EVENTS_RATIO` × the previous count (and the previous file had at least
  10), `events.json` is not written. The previous file stays, the job summary says
  why, and the run exits non-zero. A red run means GitHub emails the owner and
  nothing is committed. The cache is still saved.
  The previous file is usually a week old. Its count still covers its own
  14-day window (past shows included), so it compares like for like with the
  new 14-day count, and 0.3 still fits.
- **Artist cap:** `ARTISTS_MAX_LOOKUPS` bounds Tavily and Claude spend on a run
  when many new acts appear, such as the first run or a new metro. A week of new
  acts is usually well under 60; any over the cap wait a week.
- **Cache growth:** prune at 35 days, plus one cache key per metro.
- **Cost visibility:** every run writes a table of real (uncached) Tavily calls
  and the credits Tavily reports, and Claude calls with input, output and
  cache-read tokens per model and mode, with an estimated dollar cost. It's on
  the run's summary page.

## Batch mode (`EVENTS_BATCH=1`)

The events stage first plans all its extraction calls (one per source-page
chunk, plus one per 4 search results) and looks each up in `.cache/`. The
misses go into one Message Batch. The run polls every 30 s. Anything that
doesn't come back in time, errors, gets refused or doesn't parse is retried
directly, so a slow batch costs time, never data. Results are written to the
same cache entries a direct call would write, keyed by (model, prompt), so
switching batch mode on or off never re-bills a cached prompt.

Trade-offs:

- Most batches finish within an hour, and the API allows up to 24 h. Ours are
  about 45 small requests and usually take a few minutes. If one takes longer
  than the timeout, the batch is cancelled, so the unfinished requests aren't
  billed twice, and those requests run at full price.
- Batches reject the server-side refusal `fallbacks` parameter. On Opus or
  Sonnet, a refused batch request is retried directly, and that retry does have
  fallbacks. On Haiku nothing changes, because Haiku has no fallback anyway.
- The run takes longer, but minutes are free on a public repo.

## Monthly cost

Weekly is about 4.3 runs a month. Per run, the Miami events stage makes about
45 Claude extraction calls and about 27 Tavily calls; artists are looked up
only for new acts. Figures are per month at 4.3 runs, measured on 2026-12-12 (Haiku) or
estimated from a same-page sample (Sonnet, Opus). Claude prices are Anthropic first-party
list rates; batch is half. Method and raw numbers are in `docs/costs.md`.

| Events model | Events: direct | Events: batch | Artists (Haiku) |
|---|---|---|---|
| `claude-opus-5-5` | ~$13.40 | ~$6.70 | ~$0.15 |
| `claude-sonnet-5-5` | ~$6.00 | ~$3.00 | ~$0.15 |
| `claude-haiku-5-5` (current) | ~$0.47 | ~$0.23 | ~$0.15 |

Artist cost follows the number of new acts, not the number of runs, so it
barely changes. Quality, with the prompt fix in commit 0ea1a7d: on the same
pages all three models found the same 26 in-window shows; Opus used no event
titles as headliners, Haiku 1 and Sonnet 2. See `docs/costs.md`.

**Tavily:** roughly 250–400 credits a month, inside the 1,000 free. A run's
events fetch is about 60–70 credits; artist searches add about 3 credits per
new act, and new acts per month don't depend on how often we run. The run summary shows the exact credits
used each run.

**GitHub:** $0.
