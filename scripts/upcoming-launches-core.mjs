import { classifyTrack } from "./recent-launches-core.mjs";

export const UPCOMING_URL = "https://ll.thespacedevs.com/2.3.0/launches/upcoming/";
export const HORIZON_DAYS = 60;
export const MAX_LAUNCHES = 40;

// Launch Library 2 status ids that still describe a launch that has not finished.
const STATUSES = { 1: "go", 2: "tbd", 5: "hold", 6: "in-flight", 8: "tbc" };
// How precisely the source knows the time; anything coarser than a day hides the clock time.
const PRECISIONS = ["second", "minute", "hour", "morning", "afternoon", "day", "week", "month", "quarter", "half", "year"];

function number(value) {
  const n = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(n) ? n : null;
}
function iso(value) {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null;
}
export function precisionOf(l) {
  const name = String(l?.net_precision?.name ?? "").toLowerCase();
  const match = PRECISIONS.find((p) => name.startsWith(p) || name === p + "s");
  if (match) return match;
  if (/^q\d/i.test(name) || name.includes("quarter")) return "quarter";
  if (name.startsWith("h") && name.includes("half")) return "half";
  return "unknown";
}

/** Map one LL2 upcoming launch to the public feed shape, or null when it cannot be shown. */
export function toUpcomingLaunch(l) {
  const status = STATUSES[l?.status?.id];
  const net = iso(l?.net);
  const provider = l?.launch_service_provider;
  const lat = number(l?.pad?.latitude), lon = number(l?.pad?.longitude);
  if (!l?.id || !status || !net || !provider?.name || lat === null || lon === null) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const [vehicleFromName, missionFromName] = String(l.name ?? "").split("|").map((s) => s.trim());
  return {
    id: String(l.id),
    netUtc: net,
    windowStartUtc: iso(l.window_start),
    windowEndUtc: iso(l.window_end),
    precision: precisionOf(l),
    status,
    vehicle: l.rocket?.configuration?.full_name || l.rocket?.configuration?.name || vehicleFromName || "Unknown rocket",
    mission: l.mission?.name || missionFromName || "",
    missionType: l.mission?.type ?? null,
    orbit: l.mission?.orbit?.abbrev || l.mission?.orbit?.name || null,
    provider: provider.name,
    track: classifyTrack(provider),
    pad: {
      name: l.pad?.name ?? "",
      location: l.pad?.location?.name ?? "",
      countryCode: l.pad?.country?.alpha_2_code ?? l.pad?.country_code ?? null,
      lat,
      lon,
    },
    webcastLive: l.webcast_live === true,
    url: l.slug ? "https://spacelaunchnow.me/launch/" + l.slug : null,
  };
}

/** Launches from six hours ago (to keep a launch in flight on the list) to the horizon, soonest first. */
export function buildUpcoming(results, now = new Date()) {
  const from = now.getTime() - 6 * 3600000, to = now.getTime() + HORIZON_DAYS * 86400000, seen = new Set();
  return results
    .map(toUpcomingLaunch)
    .filter((l) => l && Date.parse(l.netUtc) >= from && Date.parse(l.netUtc) <= to)
    .filter((l) => (seen.has(l.id) ? false : (seen.add(l.id), true)))
    .sort((a, b) => a.netUtc.localeCompare(b.netUtc))
    .slice(0, MAX_LAUNCHES);
}

export function validateUpcoming(feed) {
  if (!feed || !Array.isArray(feed.launches) || Number.isNaN(Date.parse(feed.generatedAtUtc))) throw Error("Invalid upcoming launch feed");
  for (const l of feed.launches) {
    if (!l.id || !l.vehicle || !Object.values(STATUSES).includes(l.status) || !["national", "commercial"].includes(l.track)) throw Error("Invalid launch " + l.id);
    if (Number.isNaN(Date.parse(l.netUtc))) throw Error("Invalid time " + l.id);
    if (typeof l.pad?.lat !== "number" || typeof l.pad?.lon !== "number") throw Error("Missing pad coordinates " + l.id);
  }
  return feed;
}
