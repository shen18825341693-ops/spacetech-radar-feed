export const SOURCE_URL = "https://ll.thespacedevs.com/2.3.0/launches/";
const FINAL_STATUSES = new Set([3, 4, 7]);
// Includes payload deployed (9), which LL2 may use before a final result.
const PENDING_STATUSES = new Set([1, 2, 5, 6, 8, 9]);
const DAY_MS = 24 * 60 * 60 * 1000;

// LL2's orbital sequence excludes suborbital flights and includes failed orbital attempts.
function inspectLaunches(records, asOf) {
  const seen = new Set(), sequences = new Set(), pending = [];
  let spacexAttempts = 0, chinaAttempts = 0;
  for (const l of records) {
    if (!l.id || seen.has(l.id)) throw Error("Duplicate or missing launch ID");
    seen.add(l.id);
    if (!l.orbital_launch_attempt_count_year) continue;
    const n = l.orbital_launch_attempt_count_year;
    if (!Number.isInteger(n) || n < 1 || sequences.has(n)) throw Error("Invalid orbital sequence");
    const netMs = Date.parse(l.net);
    if (!Number.isFinite(netMs) || !l.net?.startsWith(asOf.slice(0, 4) + "-") || l.net.slice(0, 10) > asOf) throw Error("Date outside cutoff");
    if (!FINAL_STATUSES.has(l.status?.id)) {
      if (!PENDING_STATUSES.has(l.status?.id)) throw Error("Unknown orbital launch status");
      pending.push({ sequence: n, netMs });
    }
    if (!l.launch_service_provider?.id || !l.pad?.country?.alpha_2_code) throw Error("Missing attribution");
    sequences.add(n);
    if (l.launch_service_provider.id === 121) spacexAttempts++;
    // China is counted by launch-pad country, including sea launch pads coded CN by LL2.
    if (l.pad.country.alpha_2_code === "CN") chinaAttempts++;
  }
  if (sequences.size && Math.max(...sequences) !== sequences.size) throw Error("Incomplete orbital sequence");
  return { totals: { asOf, orbitalAttempts: sequences.size, spacexAttempts, chinaAttempts }, pending };
}
export function summarizeLaunches(records, asOf) {
  const { totals, pending } = inspectLaunches(records, asOf);
  if (pending.length) throw Error("Orbital result is not final");
  return totals;
}

/** Keep the last verified closed-day cutoff; finalize the old year before moving forward. */
export function annualTarget(previous, now) {
  const today = now.toISOString().slice(0, 10);
  const closedDay = new Date(Date.parse(today) - DAY_MS).toISOString().slice(0, 10);
  const lastYear = Number(previous.asOf.slice(0, 4));
  const yearEnd = `${lastYear}-12-31`;
  // If a long outage spans more than one year, advance no more than one year at a time.
  const nextYearEnd = `${lastYear + 1}-12-31`;
  const asOf = closedDay > yearEnd && previous.asOf !== yearEnd ? yearEnd
    : closedDay > nextYearEnd ? nextYearEnd : closedDay;
  return { year: Number(asOf.slice(0, 4)), asOf };
}
export function evaluateAnnualSnapshot(records, previous, now, asOf = annualTarget(previous, now).asOf) {
  const today = now.toISOString().slice(0, 10);
  const { totals, pending } = inspectLaunches(records, asOf);
  validateSnapshot(totals, previous, today);
  // A previously published result reverting to pending is not normal source lag.
  if (pending.some(({ sequence }) => sequence <= previous.orbitalAttempts))
    throw Error("Previously published orbital result is no longer final");
  if (pending.some(({ netMs }) => now.getTime() - netMs >= 2 * DAY_MS))
    throw Error("Orbital result is still pending after 48 hours");
  // Never advance the published snapshot while any result remains unresolved.
  return pending.length ? { pendingLaunchCount: pending.length } : { totals };
}
export function validateSnapshot(next, previous, today) {
  if (next.asOf.slice(0, 4) !== previous.asOf.slice(0, 4) || next.asOf < previous.asOf || next.asOf >= today ||
    ![next.orbitalAttempts, next.spacexAttempts, next.chinaAttempts].every(n => Number.isInteger(n) && n >= 0) ||
    next.orbitalAttempts < previous.orbitalAttempts || next.spacexAttempts < previous.spacexAttempts ||
    next.chinaAttempts < previous.chinaAttempts || next.spacexAttempts + next.chinaAttempts > next.orbitalAttempts)
    throw Error("Inconsistent annual snapshot; retaining prior numbers");
  return next;
}
