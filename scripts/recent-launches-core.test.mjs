import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRecent, classifyTrack, toRecentLaunch, validateRecent } from "./recent-launches-core.mjs";

const base = (over = {}) => ({
  id: "a",
  name: "Falcon 9 Block 5 | USSF-266",
  slug: "falcon-9-block-5-ussf-266",
  net: "2026-11-24T16:08:00Z",
  status: { id: 3 },
  launch_service_provider: { name: "SpaceX", type: { name: "Commercial" } },
  rocket: { configuration: { full_name: "Falcon 9 Block 5" } },
  mission: { name: "USSF-266" },
  pad: { id: 16, name: "SLC-4E", latitude: "34.632", longitude: -120.611, location: { name: "Vandenberg SFB, CA, USA" }, country: { alpha_2_code: "US" } },
  ...over,
});

test("maps an LL2 launch to the feed shape", () => {
  const l = toRecentLaunch(base());
  assert.equal(l.outcome, "success");
  assert.equal(l.track, "commercial");
  assert.equal(l.vehicle, "Falcon 9 Block 5");
  assert.equal(l.mission, "USSF-266");
  assert.equal(l.pad.lat, 34.632);
  assert.equal(l.url, "https://spacelaunchnow.me/launch/falcon-9-block-5-ussf-266");
});

test("classifies tracks with the site's overrides", () => {
  assert.equal(classifyTrack({ name: "China Aerospace Science and Technology Corporation", type: { name: "Government" } }), "national");
  assert.equal(classifyTrack({ name: "Arianespace", type: { name: "Commercial" } }), "national");
  assert.equal(classifyTrack({ name: "Rocket Lab", type: "Commercial" }), "commercial");
  assert.equal(classifyTrack({ name: "Russian Federal Space Agency (ROSCOSMOS)", type: { name: "Government" } }), "national");
});

test("drops unfinished, coordinate-less and future launches, dedupes and sorts", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  const list = buildRecent([
    base({ id: "late", net: "2026-11-30T10:00:00Z" }),
    base(),
    base(),
    base({ id: "tbd", status: { id: 1 } }),
    base({ id: "nopad", pad: { latitude: null, longitude: null } }),
    base({ id: "future", net: "2026-12-02T00:00:00Z" }),
    base({ id: "old", net: "2026-10-01T00:00:00Z" }),
  ], now);
  assert.deepEqual(list.map((l) => l.id), ["a", "late"]);
  assert.doesNotThrow(() => validateRecent({ generatedAtUtc: now.toISOString(), launches: list }));
});

test("uses the official confidential-customer label only for the exact Rocket Lab flight", () => {
  const row = base({ id: "5aa3575e-f3ff-48ec-969f-e7e4c669f866", mission: {name:"The Fast And The Curious (BlackSky Gen-3 7)"} });
  const corrected = toRecentLaunch(row);
  assert.equal(corrected.mission,"The Fast And The Curious (customer undisclosed)");
  assert.equal(corrected.url,"https://rocketlabcorp.com/missions/launches/the-fast-and-the-curious/");
  assert.equal(toRecentLaunch({...row,id:"other"}).mission,row.mission.name);
});
