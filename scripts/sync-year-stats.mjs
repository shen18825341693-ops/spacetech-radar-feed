import { fetchJson } from "./fetch-json.mjs";
import { readFile, writeFile, rename } from "node:fs/promises";
import { SOURCE_URL, annualTarget, evaluateAnnualSnapshot } from "./year-stats-core.mjs";
const path = new URL("../public/data/year-stats.json", import.meta.url);
const previous = JSON.parse(await readFile(path, "utf8"));
const now = new Date();
const { year, asOf } = annualTarget(previous, now);
const end = new Date(Date.parse(asOf) + 86400000).toISOString();
const switching = Number(previous.asOf.slice(0, 4)) !== year;
const baseline = switching
  ? { year, asOf: `${year}-01-01`, orbitalAttempts: 0, spacexAttempts: 0, chinaAttempts: 0 }
  : previous;
let next = { ...previous, checkedAtUtc: now.toISOString() }, failed = false;
delete next.pendingLaunchCount;
try {
  const url = new URL(SOURCE_URL);
  url.search = new URLSearchParams({ net__gte: `${year}-01-01T00:00:00Z`, net__lt: end, limit: "1000", mode: "normal" }).toString();
  const deadlineAt = Date.now() + 180000;
  let page = url.href, count, records = [], pages = 0;
  while (page) {
    const target = new URL(page);
    if (target.origin !== url.origin || target.pathname !== url.pathname || ++pages > 12) throw Error("Unexpected pagination");
    const data = await fetchJson(page, { deadlineAt });
    if (!Array.isArray(data.results) || !Number.isInteger(data.count) || (count !== undefined && count !== data.count)) throw Error("Incomplete source response");
    count = data.count;
    records.push(...data.results);
    page = data.next;
  }
  if (records.length !== count) throw Error("Incomplete pagination");
  const { totals, pendingLaunchCount } = evaluateAnnualSnapshot(records, baseline, now, asOf);
  if (pendingLaunchCount) {
    next.status = "source_unchanged";
    next.pendingLaunchCount = pendingLaunchCount;
    console.info(`Awaiting ${pendingLaunchCount} orbital outcome(s); retained the last verified snapshot.`);
  } else {
    if (switching) {
      // Keep completed years in the same public feed so the existing dispatcher and
      // atomic commit cover both the previous final totals and the new year.
      const { history: oldHistory, ...closed } = previous;
      next.history = { ...oldHistory, [closed.asOf.slice(0, 4)]: closed };
    }
    next = { ...next, year, ...totals, sourceUrl: SOURCE_URL, sourceName: "Launch Library 2", methodology: "Completed orbital attempts; SpaceX provider 121; China pad country CN; UTC cutoff, suborbital excluded.", recordsFetched: records.length, status: !switching && totals.asOf === previous.asOf ? "source_unchanged" : "updated" };
  }
} catch (e) {
  failed = true;
  next.status = "error";
  console.error(e.message);
}
await writeFile(new URL(path.href + ".tmp"), JSON.stringify(next, null, 2) + "\n");
await rename(new URL(path.href + ".tmp"), path);
console.log(JSON.stringify(next));
if (failed) process.exitCode = 1;
