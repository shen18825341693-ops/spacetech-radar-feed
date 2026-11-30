import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeNewsItems, normalizeNewsUrl } from "../../src/lib/ingest.ts";
const item = {
  sourceId: "nasa",
  url: "https://www.nasa.gov/news-release/CaseSensitive?utm_source=feed",
  title: "A mission announcement",
  track: "national",
  entityIds: ["usa"],
  publishedDate: "2026-11-25",
  firstSeenAtUtc: "2026-11-28T00:00:00Z",
};
test("URLs retain case, strip tracking, and reject script links", () => {
  assert.equal(normalizeNewsUrl(item.url), "https://www.nasa.gov/news-release/CaseSensitive");
  assert.throws(() => normalizeNewsUrl("javascript:alert(1)"));
});
test("reruns update a headline without rediscovering it", () => {
  const first = mergeNewsItems([], [item]);
  const next = mergeNewsItems(first, [
    {
      ...item,
      url: "https://www.nasa.gov/news-release/CaseSensitive",
      title: "Corrected mission headline",
      firstSeenAtUtc: "2026-11-29T00:00:00Z",
    },
  ]);
  assert.equal(next.length, 1);
  assert.equal(next[0].title, "Corrected mission headline");
  assert.equal(next[0].firstSeenAtUtc, item.firstSeenAtUtc);
  assert.deepEqual(mergeNewsItems(next, []), next);
});
test("source publication date takes priority over discovery date", () => {
  const result = mergeNewsItems(
    [],
    [
      item,
      { ...item, url: "https://www.nasa.gov/news-release/older", publishedDate: "2025-01-01" },
      { ...item, url: "https://www.nasa.gov/news-release/undated", publishedDate: null },
    ],
  );
  assert.deepEqual(
    result.map((x) => x.publishedDate),
    ["2026-11-25", "2025-01-01", null],
  );
});
test("a recent record at the end of a publisher response is retained before source limits", async () => {
  const { selectNewsCandidates } = await import("../../src/lib/ingest.ts");
  const old = Array.from({ length: 20 }, (_, i) => ({
    ...item,
    url: "https://www.nasa.gov/news-release/old-" + i,
    publishedDate: "2025-01-01",
  }));
  const latest = {
    ...item,
    url: "https://www.nasa.gov/news-release/latest",
    publishedDate: "2026-11-30",
  };
  const selected = selectNewsCandidates([...old, latest], 20);
  assert.equal(selected.length, 20);
  assert.equal(selected[0].url, latest.url);
});
