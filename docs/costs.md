# Costs: method and raw numbers

This page backs up the short **Costs** section in the README. It assumes one pipeline run per week (Wednesday morning), so about 4.3 runs a month. Everything is for the Miami metro, which covers Miami and Fort Lauderdale.

Measured on 2026-12-12. This was the first run with the fixed extraction prompt from commit 0ea1a7d: the headliner must be a performer, and a county check drops venues outside the metro.

## What was measured, and what was estimated

| Number | Measured or estimated | How |
|---|---|---|
| Haiku events tokens and Tavily credits | **Measured** | Full pipeline run with no cache: `EVENTS_MODEL=claude-haiku-5-5 ARTISTS_MODEL=claude-haiku-5-5 npm run pipeline -- miami`. Then the events extraction was run again on the same cached pages, with the Claude cache cleared, to get the events-only token count. |
| Haiku artists, cold (every act new) | **Measured** | Artists stage with an empty `artists.json`, the identity cache cleared and `ARTISTS_MAX_LOOKUPS=500`. All 91 acts were looked up. |
| Haiku artists, weekly steady state | Estimated | Measured cost per act × an estimate of new acts per week (below). |
| Sonnet and Opus events tokens | Estimated from a measured sample | The same 10 of the 40 extraction calls (every 4th call), with the same pages and prompt, were run on Sonnet 5.5 and Opus 5.5. Output tokens were scaled to the full run by the ratio of input tokens (353,772 / 71,136 = 4.97). Input tokens are the same for every model: Sonnet and Opus counted exactly the same input on the sample. |
| Opus artists | Estimated | Haiku's measured tokens per act, priced at Opus rates. |
| Tavily credits per call type, price per credit | From Tavily's docs | [tavily.com/pricing](https://www.tavily.com/pricing) and [docs.tavily.com/documentation/api-credits](https://docs.tavily.com/documentation/api-credits), read 2026-12-12. |

Claude prices per million tokens (input / output): Haiku 5.5 $0.10 / $0.50, Sonnet 5.5 $2 / $10, Opus 5.5 $4 / $20. The Message Batches API costs half. The same table is in `pipeline/lib/claude.ts`.

## Raw run summaries

**Run 1: full pipeline on Haiku, fresh Tavily fetch** (157 s). It wrote 106 shows from 40 extraction calls, with 0 failures. Artists: 91 acts in scope. 73 were already in the committed `artists.json` and 18 were new, so 18 were looked up.

| Tavily | calls | credits |
|---|--:|--:|
| search (events: 11 discovery + 2 search-only sources) | 13 | 13 |
| extract (events: 14 source pages) | 14 | 7 |
| search (artists: 18 acts) | 47 | 47 |
| **total** | **74** | **67** |

On Claude, run 1 made 63 calls: 483,096 input tokens and 167,878 output tokens, $0.132 in all.

**Events stage alone** (same pages, Claude cache cleared):

| Model | calls | input tok | output tok | cost | status |
|---|--:|--:|--:|--:|---|
| Haiku 5.5 | 40 | 353,772 | 144,568 | $0.108 | measured, full run |
| Sonnet 5.5 | 10 (sample) | 71,136 | 13,582 | $0.278 | measured on the sample |
| Opus 5.5 | 10 (sample) | 71,136 | 16,987 | $0.624 | measured on the sample |
| Sonnet 5.5, full run | 40 | 353,772 | ~67,500 | ~$1.38 | scaled from the sample |
| Opus 5.5, full run | 40 | 353,772 | ~84,500 | ~$3.10 | scaled from the sample |

Haiku writes about twice as many output tokens per show as Sonnet or Opus: 405 compared with about 210. Because Haiku's tokens are so cheap, this changes little.

As a cross-check, run 1's total ($0.132) minus the events-only cost ($0.108) leaves $0.025 for the 18 artist lookups. That matches the cold run's $0.0011 per act.

**Run 2: artists cold on Haiku** (all 91 acts new, 128 s). It made 236 Tavily searches: 190 billed, plus 46 that hit the cache from run 1, so the cold total is 236 credits, or 2.6 per act. Claude made 105 calls, with 618,016 input tokens and 72,469 output tokens, $0.098 in all. That is **$0.0011 and 2.6 Tavily credits per act**. Opus prices give about $0.043 per act.

## Steady state with weekly runs

- **Events:** every run fetches every source again. That costs 20 Tavily credits (13 searches + 7 for extracts) and 40 Claude calls. None of the current sources use `map`. Each of the 11 "broken" sources changed to map-then-extract would add about 2–4 credits.
- **Artists:** only acts not yet in `artists.json`, plus acts last checked more than 60 days ago, are looked up. The listings cover 14 days, and each act stays known for 60 days, so each week brings in roughly one new week of acts. In this run, 29–34 acts (out of 91–102, depending on the model) appear only in the second week. Some acts play every week, which lowers the count, and 60-day rechecks add a few back (at most about 91 / 8.6 weeks ≈ 11 a week, and far fewer in practice). **Estimate: about 32 lookups a week (range 20–40).** That is about 83 Tavily credits and $0.035 of Haiku per run.

| Tavily, weekly runs | credits |
|---|--:|
| Events per run (measured) | 20 |
| New artists per run (about 32 × 2.6) | ~83 |
| **Per run** | **~103** |
| **Per month (× 4.3)** | **~446** |
| Free allowance (Researcher plan) | 1,000 a month |
| Cost above the allowance | $0 (pay-as-you-go would be $0.008 per credit) |

The first cold run costs about 256 credits (20 for events + 236 for artists) and also fits in the free month. Weekly runs use less than half the free credits. Even daily runs would use about 600 credits a month for events plus about 400 for artists, right at the limit. Every 100 credits above 1,000 would cost $0.80 at pay-as-you-go rates.

Tavily credit costs per call type, from the API-credits docs:
- Search: 1 credit (basic) or 2 credits (advanced).
- Extract: 1 credit per 5 successful URLs (basic) or 2 per 5 (advanced).
- Map: 1 credit per 10 pages, or 2 per 10 with instructions.
- Failed extracts and maps are not charged.

The pipeline uses only basic search. In run 1, the 14 extract calls were billed 7 credits.

**GitHub:** Actions minutes on standard runners and GitHub Pages are free for a public repository ([Actions billing](https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions)), so they cost $0.

## Quality comparison

Two comparisons:
- **Same pages:** the 10-call sample. All three models used the fixed prompt on identical page text, so this is the fair comparison.
- **Full runs:** Haiku's fresh run against the saved Opus and Sonnet runs (`.cache/compare/`). The saved runs used the **old** prompt and an earlier fetch, so their search results differ. Read the full-run differences with that in mind.

| | Haiku 5.5 | Sonnet 5.5 | Opus 5.5 |
|---|--:|--:|--:|
| Same pages: shows extracted (any date) | 72 | 67 | 80 |
| Same pages: shows in the 14-day window | **26** | **26** | **26** |
| Same pages, in window: date+venue shared with Opus | 17 of 20 | 18 of 19 | — |
| Same pages, in window: headliner is a title, not the act | 1 ("The Jazz Room Miami: A Holiday Special") | 2 ("Marvin Gaye in a Night of Soul", "Egyptian Night") | 0 |
| Full run: shows (acts, venues) | 106 (91, 60) | 113 (102, 60) | 106 (95, 56) |
| Full run: date+venue overlap with Opus | 80 of 98 | 93 of 102 | — |
| Full run: headliners that look like event titles | 15 | 31 (old prompt) | 21 (old prompt) |
| Full run: out-of-metro shows | 0 | 1 (The Green Parrot, Key West) | 0 |
| Full run: time / price / ticket URL filled | 84% / 43% / 51% | 80% / 42% / 57% | 79% / 42% / 52% |

**Recall.** On identical pages, the three models found the **same 26 in-window shows**. Haiku missed one that Opus found (Little Havana Under the Stars, Dec 17). Haiku and Sonnet both found Janet Jackson at Amerant Bank Arena, which Opus missed. Opus's higher raw count (80) is all past or out-of-window dates from Miami Art Week roundups, and the pipeline drops those anyway. In window, recall is a tie. The full-run overlap with Opus is lower (80 of 98 date+venue pairs), because Haiku's fresh search returned different roundup pages: for example, no sodacitizen.com, which gave Opus several shows. Some full-run "misses" are only venue spellings, such as "LIV" vs "LIV Nightclub Miami" and "Pompeii Ballroom, Eden Roc Miami Beach" vs "Eden Roc Miami Beach".

**Headliners.** On identical pages with the fixed prompt, Opus was cleanest. Haiku kept one title ("The Jazz Room Miami: A Holiday Special"). Sonnet used two titles: "Marvin Gaye in a Night of Soul" for a Jazz Room show, and "Egyptian Night" where the performer is DJ Ahmed. Haiku put Mr. Pauer at North Beach Social, which is right per the Bandshell page. Opus and Sonnet said the Bandshell itself. In the full run, Haiku picked the performer where the old-prompt Opus run used a title:
- "Jason Bonham", not "Jason Bonham's Led Zeppelin Evening".
- "DKLIMB", not "EMO CHRISTMAS".
- "Jessy", not "Jessy & Friends".

Most of Haiku's remaining title-like headliners are listings that name no performer, which the prompt allows: "Miami Beach Holiday Festival of Lights", "The Soundtrack of Your Summer Festival", "Riot Sessions". Two are real band names that only look like titles ("Three Dog Night", "Smerks and the Night Mares"). Haiku's misses:
- It cut "Candlelight: Tribute to Adele" to "Candlelight", which is still not a performer.
- It dropped the band from "Delfeayo Marsalis & the Uptown Jazz Orchestra".

**Spot check: 12 Haiku events against their source pages.** All 12 had the right date, time, venue and price:
- Leo at Elbo Room
- Zandú at Crazy Vinyl Record (USD 19)
- Green Velvet at Sable
- New World Symphony (Dec 13, 2 pm)
- La Pachanga and The Ball & Chain Trio at Ball & Chain (both listed for Dec 12)
- The Soundtrack of Your Summer Festival
- Mr. Pauer at North Beach Social (Opus had put it at the Bandshell)
- Club 90s at Revolution Live ($23/$29/$35.25)
- Crazy Fingers at Tarpon River Brewing (free)
- Joel Corry at LIV
- Secret Thursdays at Do Not Sit On The Furniture (Dec 24)

Three of the 12 headliners are series names on listings that name no performer. One duplicate got through: Festival of Lights is listed both "in front of The Betsy" and at "Ocean Drive" on Dec 12. Opus and Sonnet each have one duplicate too.

**Artists (cold Haiku run vs the committed Opus `artists.json`):**
- **Local tags:** 27 of 91 acts are tagged local on Haiku, against 39 of 111 on Opus. Both make the same kind of mistake:
  - **Zandú** (Venezuela) is still tagged local on Haiku.
  - **Sullivan King** is tagged local with no hometown on Haiku. Opus had Los Angeles and still tagged it local.
  - Yuletide Carolers (New York) and Arodes (Alicante, Spain) are tagged local on Haiku.
  - Tal Cohen and Mr. Pauer are Miami-based, so their local tags are probably right.

  This is a prompt problem, not a model problem: `isLocal` is not checked against the hometown.
- **Videos:** Haiku found a video for 55 of 91 acts (60%), against 70 of 111 (63%) for Opus. On the 73 acts both runs share:
  - 20 have the same video, and 27 have a different one, mostly a different live clip of the same act.
  - Haiku gave up on 5 acts where Opus had a reasonable video (New World Symphony, Crazy Fingers, The Ball & Chain Trio).
  - Weaker Haiku picks: a Kravis Center promo for Kenny G, and a SoundCloud track for "The Resistance" that may be a namesake.

## Re-running these measurements

From a worktree with no `.cache/`, with keys in the main checkout's `.env`:

```bash
EVENTS_MODEL=claude-haiku-5-5 ARTISTS_MODEL=claude-haiku-5-5 npm run pipeline -- miami
```

This costs about 67 Tavily credits and $0.13. For the cold artists cost, empty `public/data/artists.json`, delete `.cache/claude-artist-identity`, and run `ARTISTS_MAX_LOOKUPS=500 npm run pipeline:artists -- miami`. That costs about 190 more credits, because run 1's searches are still cached. Afterwards, restore `public/data/` with `git checkout public/data`.
