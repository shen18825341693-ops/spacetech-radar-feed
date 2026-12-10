# P0 / P1 editorial evidence

The hourly official-news run publishes a bounded optional attachment beside the
existing news JSON. NASA and ESA RSS descriptions provide up to two short
publisher statements per article. RSS image labels are used as supplied.
Unclassified images and all usage rights require review. No media downloads
or article-body requests are made for the RSS pilot. The attachment records
its matching news snapshot, extraction time and targeted search coverage.
Readers must use the original news source for freshness.

Rocket Lab uses its official newsroom with a new source ID to prevent a
successful newsroom check from refreshing old investor-site items. SpaceX
keeps its investor source and adds the SEC issuer submissions endpoint as a
separate disclosure source. SEC filing titles do not imply any contract or
mission outcome. China Rocket has a restricted Jielong title filter on the
CASC launch list. Up to two undated article links may be checked per cycle.
A year is never inferred from a month/day listing.

403 or 429 from robots stops that channel for the run. An alternative source
has its own robots check and evidence. Direct checks from the development
environment received 403 for Rocket Lab newsroom and SpaceX investor/SEC
access, while the CASC listing and a linked article were readable. GitHub
production behavior is not inferred from these checks.

## Real sample replay

On 2026-12-10, we downloaded NASA's public RSS with its robots policy checked.
These five items from 2026-12-09 were parsed from the same feed. Before counts
exclude headline facts already available in both versions. The baseline raw
page openings are the five openings required to retrieve equivalent evidence,
rather than measured human activity. All nine media links need rights review.

| NASA sample | Additional source statements before / after | Needed page openings before / after | Indexed media before / after | Pending media |
| --- | --- | --- | --- | --- |
| Science Activation | 0 / 1 | 1 / 0 | 0 / 1 | 1 unclassified |
| Moon Base transportation contract | 0 / 2 | 1 / 0 | 0 / 1 | 1 unclassified |
| Weather models | 0 / 1 | 1 / 0 | 0 / 3 | 3 unclassified |
| Artemis III tanking test | 0 / 2 | 1 / 0 | 0 / 1 | 1 unclassified |
| Chandra black hole pair | 0 / 1 | 1 / 0 | 0 / 2 | 1 render and 1 unclassified |

Five local parser replays of the entire RSS took 38–42 ms (38 ms median).
This excludes network and human review. The 5 → 0 comparison is for locating
initial evidence only. Actual publishing verification may still require the
original page. No material is counted as rights-cleared or independently verified.

## Scheduling and rollback

GitHub cron and the checked-in Worker use the same timing. If both are live,
they may each enqueue a run. Repository concurrency serializes runs but does
not guarantee deduplication of all invocations. Commit cadence shows recent
hourly updates but does not establish the Worker production configuration.
This change keeps both schedules as configured. There is no additional
scheduled job. Expect zero extra runs and up to two additional CASC requests
in an existing hourly run. Actual billing access has not been verified.

Roll back the Hub reader first if deployed. Revert this PR to restore source
and publication behavior. Existing feed paths and schema remain in service.

## Review follow-up: repeated source checks

A card separates the publisher date, the original extraction time for that
evidence version and the current successful source check. An attributed 304
keeps the prior extraction and publication date. A 200 with identical content
also keeps the extraction time. A 200 whose current evidence is absent drops
that card; a failed source does not carry the card forward. Conditional requests
resume only with a matching saved card set for the evidence source. A source
failure may cause one unconditional read at recovery.

Conservative RSS selection rejects oversized summaries instead of cutting
them, incomplete teasers and ambiguous fragments. The card points to its
actual publisher RSS URL, article URL and full extracted sentence. Image
labels requiring truncation are omitted. The consumer contract fixture begins
with actual NASA and ESA artifacts from a local 2026-12-10 run, then uses the
production lifecycle function to simulate a 304 after seven hours. This checks
timestamp semantics without assuming the two publishers returned real 304s.
