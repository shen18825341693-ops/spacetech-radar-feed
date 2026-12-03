import { readFile, writeFile, rename } from "node:fs/promises";
import { SOURCE_URL, evaluateAnnualSnapshot } from "./year-stats-core.mjs";
const path = new URL("../public/data/year-stats.json", import.meta.url);
const previous = JSON.parse(await readFile(path, "utf8"));
const now = new Date(), today = now.toISOString().slice(0, 10);
let next = { ...previous, checkedAtUtc: now.toISOString() }, failed = false;
delete next.pendingLaunchCount;
try {
  const url = new URL(SOURCE_URL);
  url.search = new URLSearchParams({ net__gte: "2026-01-01T00:00:00Z", net__lt: today + "T00:00:00Z", limit: "1000", mode: "normal" }).toString();
  let page = url.href, count, records = [], pages = 0;
  while (page) {
    const target = new URL(page);
    if (target.origin !== url.origin || target.pathname !== url.pathname || ++pages > 12) throw Error("Unexpected pagination");
    const r = await fetch(page, { signal: AbortSignal.timeout(20000), headers: { "User-Agent": "SpaceTechRadar/1.1" } });
    if (!r.ok) throw Error("Source HTTP " + r.status);
    const data = await r.json();
    if (!Array.isArray(data.results) || !Number.isInteger(data.count) || (count !== undefined && count !== data.count)) throw Error("Incomplete source response");
    count = data.count;
    records.push(...data.results);
    page = data.next;
  }
  if (records.length !== count) throw Error("Incomplete pagination");
  const { totals, pendingLaunchCount } = evaluateAnnualSnapshot(records, previous, now);
  if (pendingLaunchCount) {
    next.status = "source_unchanged";
    next.pendingLaunchCount = pendingLaunchCount;
    console.info(`Awaiting ${pendingLaunchCount} orbital outcome(s); retained the last verified snapshot.`);
  } else {
    next = { ...next, ...totals, sourceUrl: SOURCE_URL, sourceName: "Launch Library 2", methodology: "Completed orbital attempts; SpaceX provider 121; China pad country CN; UTC cutoff, suborbital excluded.", recordsFetched: records.length, status: totals.asOf === previous.asOf ? "source_unchanged" : "updated" };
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
