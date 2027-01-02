import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const sources = JSON.parse(
  await readFile(new URL("../../data/news-sources.json", import.meta.url), "utf8"),
);
const feed = JSON.parse(
  await readFile(new URL("../../public/data/official-news.json", import.meta.url), "utf8"),
);
const ids = new Set(sources.map((s) => s.id));
assert.equal(feed.schemaVersion, 1);
assert.ok(Number.isFinite(Date.parse(feed.checkedAtUtc)));
assert.ok(["ok", "partial", "error"].includes(feed.status));
assert.equal(feed.sources.length, sources.length);
assert.ok(Array.isArray(feed.items));
const urls = new Set();
for (const item of feed.items) {
  assert.ok(ids.has(item.sourceId));
  assert.ok(!urls.has(item.url));
  urls.add(item.url);
  const source = sources.find((s) => s.id === item.sourceId);
  assert.equal(new URL(item.url).protocol, "https:");
  assert.ok(source.hosts.includes(new URL(item.url).hostname.replace(/^www\./, "")));
  assert.equal(item.track, source.track);
  assert.ok(item.dateKind === undefined || item.dateKind === "mission");
  if (item.collectionMethod !== undefined) assert.equal(item.collectionMethod, "manual_verified");
  if (item.dateKind === "mission") assert.ok(["planned", "listed"].includes(item.missionPhase));
  assert.ok(item.title.length >= 12 && item.title.length <= 400);
  assert.ok(Number.isFinite(Date.parse(item.firstSeenAtUtc)));
  assert.ok(item.publishedDate === null || /^\d{4}-\d{2}-\d{2}$/.test(item.publishedDate));
}
// New runner records automatic and manually verified coverage separately.
for (const source of feed.sources) {
  if (source.automaticCount === undefined) continue; // previous valid snapshots
  const saved = feed.items.filter(item => item.sourceId === source.id);
  const automatic = saved.filter(item => item.collectionMethod !== "manual_verified");
  assert.equal(source.automaticCount, automatic.length);
  assert.equal(source.manualVerifiedCount, saved.length - automatic.length);
  assert.equal(source.datedAutomaticCount, automatic.filter(item => item.publishedDate).length);
  assert.equal(source.collectedCount, saved.length);
  if (source.status === "ok") assert.ok(automatic.length > 0);
}
console.log(
  `Validated ${feed.items.length} official headlines and ${feed.sources.length} source states`,
);
const evidence = JSON.parse(
  await readFile(new URL("../../public/data/editorial-evidence.v1.json", import.meta.url), "utf8"),
);
assert.equal(evidence.schemaVersion, 1);
assert.equal(evidence.newsCheckedAtUtc, feed.checkedAtUtc);
assert.equal(evidence.generatedAtUtc, feed.checkedAtUtc);
assert.ok(Array.isArray(evidence.cards) && evidence.cards.length <= 40);
assert.ok(Array.isArray(evidence.diagnostics) && evidence.diagnostics.length <= 20);
const itemsByUrl = new Map(feed.items.map(item => [item.url, item]));
for (const card of evidence.cards) {
  const item = itemsByUrl.get(card.url);
  assert.equal(card.sourceId, item?.sourceId);
  assert.equal(card.title, item.title);
  assert.equal(card.publishedDate, item.publishedDate);
  const source = feed.sources.find(source => source.id === card.sourceId);
  assert.equal(source.status, "ok");
  assert.equal(card.sourceCheckedAtUtc, source.lastSuccessAtUtc);
  assert.equal(new URL(card.rssUrl).protocol, "https:");
  assert.equal(card.verification, "publisher_extract_unverified");
  assert.ok(Date.parse(card.extractedAtUtc) <= Date.parse(evidence.generatedAtUtc));
  assert.ok(card.facts.length <= 2 && card.assets.length <= 4);
}
