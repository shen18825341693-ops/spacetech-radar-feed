import { test } from "node:test";
import assert from "node:assert/strict";
import { buildArchive, buildIndex, isoWeek } from "./weekly-archive-core.mjs";

const l = (id, utc, outcome = "success") => ({ id, utc, outcome, vehicle: "Falcon 9", track: "commercial" });
const n = (id, firstSeenAtUtc, publishedDate) => ({ id, url: "https://example.com/" + id, title: id, sourceId: "s", track: "commercial", firstSeenAtUtc, ...(publishedDate ? { publishedDate } : {}) });

test("ISO weeks run Monday to Sunday in UTC, across the new year", () => {
  assert.deepEqual(isoWeek(new Date("2026-12-03T16:00:00Z")), { id: "2026-w49", fromDate: "2026-11-30", toDate: "2026-12-06" });
  assert.equal(isoWeek(new Date("2026-11-30T00:00:00Z")).id, "2026-w49");
  assert.equal(isoWeek(new Date("2026-11-29T23:59:00Z")).id, "2026-w48");
  assert.equal(isoWeek(new Date("2027-01-01T12:00:00Z")).id, "2026-w53");
  assert.equal(isoWeek(new Date("2025-12-29T12:00:00Z")).id, "2026-w01");
});

test("groups completed launches and headlines by week and skips a half-covered first week", () => {
  const out = buildArchive(
    { launches: [l("a", "2026-11-05T10:00:00Z"), l("b", "2026-11-10T10:00:00Z"), l("c", "2026-12-01T10:00:00Z"), l("d", "2026-12-02T10:00:00Z", "planned")] },
    { items: [n("x", "2026-12-01T00:00:00Z")] },
    {},
    new Date("2026-12-03T16:00:00Z"),
  );
  assert.deepEqual(Object.keys(out).sort(), ["2026-w46", "2026-w49"]);
  assert.equal(out["2026-w46"].final, true);
  assert.equal(out["2026-w49"].final, false);
  assert.deepEqual(out["2026-w49"].launches.map((x) => x.id), ["c"]);
  assert.deepEqual(out["2026-w49"].news.map((x) => x.id), ["x"]);
});

test("keeps launches already archived after they leave the feed", () => {
  const stored = { "2026-w46": { week: "2026-w46", fromDate: "2026-11-09", toDate: "2026-11-15", launches: [l("old", "2026-11-09T01:00:00Z")], news: [] } };
  const out = buildArchive({ launches: [l("b", "2026-11-10T10:00:00Z")] }, null, stored, new Date("2026-12-03T00:00:00Z"));
  assert.deepEqual(out["2026-w46"].launches.map((x) => x.id), ["b", "old"]);
  const index = buildIndex({ ...stored, ...out });
  assert.equal(index.weeks[0].week, "2026-w49");
  assert.equal(index.weeks.find((w) => w.week === "2026-w46").launches, 2);
});

test("files headlines by publication date and moves back-catalogue items that were filed by first-seen date", () => {
  const stored = {
    "2026-w49": { week: "2026-w49", fromDate: "2026-11-30", toDate: "2026-12-06", launches: [], news: [n("misfiled", "2026-12-06T04:00:00Z", "2026-11-10")] },
  };
  const out = buildArchive(
    { launches: [l("a", "2026-11-09T10:00:00Z"), l("b", "2026-12-01T10:00:00Z")] },
    { items: [n("fresh", "2026-12-06T04:00:00Z", "2026-12-02"), n("old-catalogue", "2026-12-06T04:00:00Z", "2025-12-29"), n("undated", "2026-12-03T04:00:00Z"), n("future", "2026-12-04T04:00:00Z", "2027-01-01")] },
    stored,
    new Date("2026-12-06T12:00:00Z"),
  );
  assert.deepEqual(out["2026-w49"].news.map((x) => x.id).sort(), ["fresh", "future", "undated"]);
  assert.deepEqual(out["2026-w46"].news.map((x) => x.id), ["misfiled"]);
  assert.ok(!JSON.stringify(out).includes("old-catalogue"));
});
