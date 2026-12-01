import { readFile, writeFile, rename } from "node:fs/promises";
import { HORIZON_DAYS, UPCOMING_URL, buildUpcoming, validateUpcoming } from "./upcoming-launches-core.mjs";
const path = new URL("../public/data/upcoming-launches.json", import.meta.url);
const now = new Date();
let previous = { generatedAtUtc: null, launches: [] };
try { previous = JSON.parse(await readFile(path, "utf8")); } catch {}
let next = { ...previous, checkedAtUtc: now.toISOString() }, failed = false;
try {
  const url = new URL(UPCOMING_URL);
  url.search = new URLSearchParams({
    net__gte: new Date(now.getTime() - 6 * 3600000).toISOString(),
    net__lte: new Date(now.getTime() + HORIZON_DAYS * 86400000).toISOString(),
    ordering: "net",
    limit: "60",
    mode: "normal",
  }).toString();
  const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { "User-Agent": "SpaceTechRadar/1.1" } });
  if (!r.ok) throw Error("Source HTTP " + r.status);
  const data = await r.json();
  if (!Array.isArray(data.results)) throw Error("Incomplete source response");
  const launches = buildUpcoming(data.results, now);
  if (!launches.length && previous.launches?.length) throw Error("Source returned no upcoming launches; keeping previous feed");
  next = validateUpcoming({
    generatedAtUtc: now.toISOString(),
    checkedAtUtc: now.toISOString(),
    source: "Launch Library 2 (The Space Devs)",
    sourceUrl: UPCOMING_URL,
    horizonDays: HORIZON_DAYS,
    status: "updated",
    launches,
  });
} catch (e) {
  failed = true;
  next.status = "error";
  console.error(e.message);
}
await writeFile(new URL(path.href + ".tmp"), JSON.stringify(next, null, 2) + "\n");
await rename(new URL(path.href + ".tmp"), path);
console.log(`upcoming launches: ${next.launches?.length ?? 0} (${next.status})`);
if (failed) process.exitCode = 1;
