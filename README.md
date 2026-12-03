# SpaceTech Radar public headline feed

Official public headlines checked every four hours by GitHub Actions. No account credentials, paid API or LLM is used. This repository contains only the bounded news collector and public headline metadata. The website source remains private.

The public website reads `public/data/official-news.json`. Publication dates, mission dates and discovery dates are explicitly distinguished. Publisher response order is never used to select the newest records. Failed sources retain previous records and report their status. Coverage is partial, not a complete flight or financial dataset.

Collector code and source configuration are maintained in the private spacetech-radar main branch. Export updates with its `node scripts/export-news-runner.mjs ../spacetech-radar-feed`, review the allowlisted output, then commit and push here. The exporter never copies website source or Git history.

## Recent launches (hero replay)

`public/data/recent-launches.json` lists completed orbital launches from the last 30 days (Launch Library 2, The Space Devs), refreshed every 2 hours together with the annual statistics. Each record keeps UTC time, outcome, vehicle, mission, provider, the site's national/commercial track and pad coordinates. Failures keep the previous file. The website merges it with its own reviewed launch ledger; ledger records win on the same date and launch site.

`public/data/upcoming-launches.json` lists launches that have not finished yet, from six hours ago to 60 days ahead (Launch Library 2 statuses Go, TBC, TBD, Hold and In Flight), soonest first, up to 40 records, refreshed in the same 2-hourly run. Each record keeps the NET time in UTC, how precisely that time is known (`precision`: minute, hour, day, month…), the launch window, status, vehicle, mission, orbit, provider, track and pad coordinates. Failures keep the previous file.

Schedules: official headlines every hour (`17 * * * *`), annual statistics and recent launches every 2 hours (`43 */2 * * *`). Launch Library 2 allows 15 anonymous requests per hour; each run uses about 2.

## Weekly archive

`scripts/sync-weekly-archive.mjs` runs after the launch syncs (every two hours) and writes
`public/data/weekly/<YYYY-Www>.json` — one file per ISO week (Monday–Sunday, UTC) with the completed
launches and the official headlines first seen that week — plus `public/data/weekly/index.json`.
The recent and news feeds only cover the last few weeks, so each run merges into the stored files;
archived launches stay after they leave those feeds. A week is only started once the feeds cover all
of it. The site serves these as `/weekly/<week>` pages.

## Scheduler

GitHub's own `schedule:` runs are often delayed or skipped, so a Cloudflare Worker (`spacetech-radar-scheduler`, source in `scheduler/worker.js`) triggers the workflows on time: cron `17 * * * *` runs the official news sync, `43 */2 * * *` runs annual statistics with recent and upcoming launches. It needs a Worker secret `GITHUB_TOKEN`: a fine-grained token limited to this repository with **Actions: read and write**. The `schedule:` entries stay as a backup; both share one concurrency group, so overlapping runs queue instead of racing.
