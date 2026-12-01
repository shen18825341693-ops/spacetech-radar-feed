export const SOURCE_URL = "https://ll.thespacedevs.com/2.3.0/launches/";
// LL2's orbital sequence excludes suborbital flights and includes failed orbital attempts.
export function summarizeLaunches(records, asOf) {
  const seen = new Set(), sequences = new Set();
  let spacexAttempts = 0, chinaAttempts = 0;
  for (const l of records) {
    if (!l.id || seen.has(l.id)) throw Error("Duplicate or missing launch ID");
    seen.add(l.id);
    if (!l.orbital_launch_attempt_count_year) continue;
    const n = l.orbital_launch_attempt_count_year;
    if (!Number.isInteger(n) || n < 1 || sequences.has(n)) throw Error("Invalid orbital sequence");
    if (![3, 4, 7].includes(l.status?.id)) throw Error("Orbital result is not final");
    if (!l.net?.startsWith("2026-") || l.net.slice(0, 10) > asOf) throw Error("Date outside cutoff");
    if (!l.launch_service_provider?.id || !l.pad?.country?.alpha_2_code) throw Error("Missing attribution");
    sequences.add(n);
    if (l.launch_service_provider.id === 121) spacexAttempts++;
    // China is counted by launch-pad country, including sea launch pads coded CN by LL2.
    if (l.pad.country.alpha_2_code === "CN") chinaAttempts++;
  }
  if (!sequences.size || Math.max(...sequences) !== sequences.size) throw Error("Incomplete orbital sequence");
  return { asOf, orbitalAttempts: sequences.size, spacexAttempts, chinaAttempts };
}
export function validateSnapshot(next, previous, today) {
  if (next.asOf < previous.asOf || next.asOf >= today ||
    ![next.orbitalAttempts, next.spacexAttempts, next.chinaAttempts].every(n => Number.isInteger(n) && n >= 0) ||
    next.orbitalAttempts < previous.orbitalAttempts || next.spacexAttempts < previous.spacexAttempts ||
    next.chinaAttempts < previous.chinaAttempts || next.spacexAttempts + next.chinaAttempts > next.orbitalAttempts)
    throw Error("Inconsistent annual snapshot; retaining prior numbers");
  return next;
}
