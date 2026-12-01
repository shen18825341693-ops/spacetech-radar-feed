# SpaceTech Radar public headline feed

Official public headlines checked every four hours by GitHub Actions. No account credentials, paid API or LLM is used. This repository contains only the bounded news collector and public headline metadata. The website source remains private.

The public website reads `public/data/official-news.json`. Publication dates, mission dates and discovery dates are explicitly distinguished. Publisher response order is never used to select the newest records. Failed sources retain previous records and report their status. Coverage is partial, not a complete flight or financial dataset.

Collector code and source configuration are maintained in the private spacetech-radar main branch. Export updates with its `node scripts/export-news-runner.mjs ../spacetech-radar-feed`, review the allowlisted output, then commit and push here. The exporter never copies website source or Git history.

## Recent launches (hero replay)

`public/data/recent-launches.json` lists completed orbital launches from the last 30 days (Launch Library 2, The Space Devs), refreshed every 2 hours together with the annual statistics. Each record keeps UTC time, outcome, vehicle, mission, provider, the site's national/commercial track and pad coordinates. Failures keep the previous file. The website merges it with its own reviewed launch ledger; ledger records win on the same date and launch site.

Schedules: official headlines every hour (`17 * * * *`), annual statistics and recent launches every 2 hours (`43 */2 * * *`). Launch Library 2 allows 15 anonymous requests per hour; each run uses about 2.
