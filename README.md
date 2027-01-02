# SpaceTech Radar public headline feed

Official public headlines checked every hour by GitHub Actions. No account credentials, paid API or LLM is used. This repository contains only the bounded news collector and public headline metadata. The website source remains private.

The public website reads `public/data/official-news.json`. Publication dates, mission dates and discovery dates are explicitly distinguished. Publisher response order is never used to select the newest records. Failed sources retain previous records and report their status. Coverage is partial, not a complete flight or financial dataset.

Collector code and source configuration are maintained in this repository. The private website repository contains historical collector copies and an exporter: compare changes before exporting so newer runner fixes are not overwritten. This repository contains no website credentials or private source.

## Recent launches (hero replay)

`public/data/recent-launches.json` lists completed orbital launches from the last 30 days (Launch Library 2, The Space Devs), refreshed every 2 hours together with the annual statistics. Each record keeps UTC time, outcome, vehicle, mission, provider, the site's national/commercial track and pad coordinates. Failures keep the previous file. The website merges it with its own reviewed launch ledger; ledger records win on the same date and launch site.

`public/data/upcoming-launches.json` lists launches that have not finished yet, from six hours ago to 60 days ahead (Launch Library 2 statuses Go, TBC, TBD, Hold and In Flight), soonest first, up to 40 records, refreshed in the same 2-hourly run. Each record keeps the NET time in UTC, how precisely that time is known (`precision`: minute, hour, day, month…), the launch window, status, vehicle, mission, orbit, provider, track and pad coordinates. Failures keep the previous file.

Schedules: official headlines every hour (`17 * * * *`), annual statistics and recent launches every 2 hours (`43 */2 * * *`). Launch Library 2 allows 15 anonymous requests per hour; a normal run currently uses about 5 requests (three annual pages plus recent and upcoming). Transient retries can add requests and honor bounded Retry-After delays.

## Weekly archive

`scripts/sync-weekly-archive.mjs` runs after the launch syncs (every two hours) and writes
`public/data/weekly/<YYYY-Www>.json` — one file per ISO week (Monday–Sunday, UTC) with the completed
launches and the official headlines first seen that week — plus `public/data/weekly/index.json`.
The recent and news feeds only cover the last few weeks, so each run merges into the stored files;
archived launches stay after they leave those feeds. A week is only started once the feeds cover all
of it. The site serves these as `/weekly/<week>` pages.

## Scheduler

GitHub's own `schedule:` runs are often delayed or skipped, so a Cloudflare Worker (`spacetech-radar-scheduler`, source in `scheduler/worker.js`) triggers the workflows on time: cron `17 * * * *` runs the official news sync, `43 */2 * * *` runs annual statistics with recent and upcoming launches. It needs a Worker secret `GITHUB_TOKEN`: a fine-grained token limited to this repository with **Actions: read and write**. The `schedule:` entries stay as a backup; both share one concurrency group, so overlapping runs queue instead of racing.

## Feed health repair — 6 December 2026

- Public data requests retry at most three times for timeouts, network errors, HTTP 408/429/500/502/503/504. Each attempt has a 30-second limit; annual pagination has a 180-second shared budget. Permanent failures and malformed JSON remain errors. Previous totals, source cutoff dates and launch lists are retained on failure.
- News requests allow one bounded retry for HTTP 408/429, respecting Retry-After up to 30 seconds. HTTP 403 and robots.txt restrictions are never bypassed.
- iSpace uses the public API discovered in its official site's bundle: `https://www.i-space.com.cn/api/news/list?page=1&limit=20`; `create_time` is a publication field, not a launch date.
- Orienspace uses its official `/newsPage` listing and the WeChat article URLs actually linked there. Its date format is DD/MM/YYYY. This is company-curated coverage, not a complete WeChat feed.
- Northrop uses public CMS article cards embedded in its server-rendered newsroom; these may be older than the latest release and do not include client-side search results. Skyroot only follows the official newsroom’s government/partner announcement links; unverified publication dates are left empty.
- Live QA recovered annual statistics and the newsroom adapters. SpaceX investor relations, Rocket Lab, Blue Origin and Roscosmos may still report access failures. Failures remain visible and past headlines are preserved; they are not marked healthy merely to silence an alert.

## Source coverage repair — 2 January 2027

A healthy HTTP response or a 304 alone is not enough to establish news coverage.
The capped 500-headline feed reserves one automatically collected record per represented
source before filling remaining slots in normal date order. Undated headlines stay undated
and sort after dated items; the source state warns that freshness cannot be established.
A source with no retained automatic records is marked as a coverage gap, with separate
automatic, manually verified and dated automatic record counts. A conditional request is
not reused if no automatic records remain. Existing fetch/robots/rate-limit safeguards
and the hourly schedule are unchanged.

CNSA uses its official news listing, with bounded publication-date checks on original
article pages. `scripts/news/verified-headlines.json` fills specifically verified omissions
from official publishers (CNSA annual announcement and Blue Origin Series A). These
records retain original publication dates and actual verification timestamps, are marked
`collectionMethod: "manual_verified"`, and never turn a failed source into a successful
one. Automated dated records take precedence. No scraping bypass or AI API is used.
