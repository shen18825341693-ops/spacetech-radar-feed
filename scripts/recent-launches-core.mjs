export const RECENT_URL = "https://ll.thespacedevs.com/2.3.0/launches/previous/";
export const WINDOW_DAYS = 30;

// The site's two-track rule: these commercially organised providers are shown with national programs.
const NATIONAL_PROVIDERS = [/arianespace/i, /china rocket/i, /expace/i];
const OUTCOMES = { 3: "success", 4: "failure", 7: "partial" };

export function classifyTrack(provider) {
  const name = provider?.name ?? "";
  if (NATIONAL_PROVIDERS.some((rule) => rule.test(name))) return "national";
  const type = typeof provider?.type === "string" ? provider.type : (provider?.type?.name ?? "");
  return /commercial|private/i.test(type) ? "commercial" : "national";
}

function number(value) {
  const n = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

/** Map one Launch Library 2 launch to the public feed shape, or null when it cannot be shown. */
export function toRecentLaunch(l) {
  const outcome = OUTCOMES[l?.status?.id];
  const lat = number(l?.pad?.latitude), lon = number(l?.pad?.longitude);
  const provider = l?.launch_service_provider;
  if (!l?.id || !outcome || !l.net || Number.isNaN(Date.parse(l.net)) || lat === null || lon === null || !provider?.name) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const [vehicleFromName, missionFromName] = String(l.name ?? "").split("|").map((s) => s.trim());
  // Rocket Lab confirmed the mission but publicly withheld its customer. Use the official
  // statement for this exact flight, not the aggregator's inferred payload identity.
  const confidential = l.id === "5aa3575e-f3ff-48ec-969f-e7e4c669f866";
  return {
    id: String(l.id),
    utc: new Date(l.net).toISOString(),
    outcome,
    vehicle: l.rocket?.configuration?.full_name || l.rocket?.configuration?.name || vehicleFromName || "Unknown rocket",
    mission: confidential ? "The Fast And The Curious (customer undisclosed)" : l.mission?.name || missionFromName || "",
    provider: provider.name,
    track: classifyTrack(provider),
    pad: {
      id: l.pad?.id ?? null,
      name: l.pad?.name ?? "",
      location: l.pad?.location?.name ?? "",
      countryCode: l.pad?.country?.alpha_2_code ?? l.pad?.country_code ?? null,
      lat,
      lon,
    },
    url: confidential ? "https://rocketlabcorp.com/missions/launches/the-fast-and-the-curious/" : l.slug ? "https://spacelaunchnow.me/launch/" + l.slug : null,
  };
}

/** Completed launches inside the window, oldest first, one entry per LL2 launch id. */
export function buildRecent(results, now = new Date()) {
  const from = now.getTime() - WINDOW_DAYS * 86400000, seen = new Set();
  return results
    .map(toRecentLaunch)
    .filter((l) => l && Date.parse(l.utc) <= now.getTime() && Date.parse(l.utc) >= from)
    .filter((l) => (seen.has(l.id) ? false : (seen.add(l.id), true)))
    .sort((a, b) => a.utc.localeCompare(b.utc));
}

export function validateRecent(feed) {
  if (!feed || !Array.isArray(feed.launches) || Number.isNaN(Date.parse(feed.generatedAtUtc))) throw Error("Invalid recent launch feed");
  for (const l of feed.launches) {
    if (!l.id || !l.vehicle || !["success", "failure", "partial"].includes(l.outcome) || !["national", "commercial"].includes(l.track)) throw Error("Invalid launch " + l.id);
    if (typeof l.pad?.lat !== "number" || typeof l.pad?.lon !== "number") throw Error("Missing pad coordinates " + l.id);
  }
  return feed;
}
