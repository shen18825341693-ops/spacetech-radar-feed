import { test } from "node:test";
import assert from "node:assert/strict";
import { buildUpcoming, precisionOf, toUpcomingLaunch, validateUpcoming } from "./upcoming-launches-core.mjs";

const base = (over = {}) => ({
  id: "u1",
  name: "Long March 7A | ChinaSat-X",
  slug: "long-march-7a-chinasat-x",
  net: "2026-12-05T12:30:00Z",
  window_start: "2026-12-05T12:30:00Z",
  window_end: "2026-12-05T13:10:00Z",
  net_precision: { id: 1, name: "Minute", abbrev: "MIN" },
  status: { id: 1, abbrev: "Go" },
  launch_service_provider: { name: "China Aerospace Science and Technology Corporation", type: { name: "Government" } },
  rocket: { configuration: { full_name: "Long March 7A" } },
  mission: { name: "ChinaSat-X", type: "Communications", orbit: { name: "Geostationary Transfer Orbit", abbrev: "GTO" } },
  pad: { name: "LC-201", latitude: 19.614, longitude: "110.951", location: { name: "Wenchang Space Launch Site, China" }, country: { alpha_2_code: "CN" } },
  ...over,
});

test("maps an LL2 upcoming launch to the feed shape", () => {
  const l = toUpcomingLaunch(base());
  assert.equal(l.status, "go");
  assert.equal(l.precision, "minute");
  assert.equal(l.track, "national");
  assert.equal(l.orbit, "GTO");
  assert.equal(l.pad.lon, 110.951);
  assert.equal(l.url, "https://spacelaunchnow.me/launch/long-march-7a-chinasat-x");
});

test("reads coarse time precision", () => {
  assert.equal(precisionOf({ net_precision: { name: "Month" } }), "month");
  assert.equal(precisionOf({ net_precision: { name: "Day" } }), "day");
  assert.equal(precisionOf({}), "unknown");
});

test("keeps unfinished launches inside the horizon, soonest first", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  const list = buildUpcoming([
    base({ id: "later", net: "2026-12-20T00:00:00Z", status: { id: 2 } }),
    base(),
    base(),
    base({ id: "flying", net: "2026-12-01T09:00:00Z", status: { id: 6 } }),
    base({ id: "done", status: { id: 3 } }),
    base({ id: "stale", net: "2026-11-30T00:00:00Z" }),
    base({ id: "far", net: "2027-06-01T00:00:00Z" }),
  ], now);
  assert.deepEqual(list.map((l) => l.id), ["flying", "u1", "later"]);
  assert.doesNotThrow(() => validateUpcoming({ generatedAtUtc: now.toISOString(), launches: list }));
});
