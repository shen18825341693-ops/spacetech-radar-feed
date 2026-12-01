import { readFile, writeFile, rename } from "node:fs/promises";
const path = new URL("../public/data/year-stats.json", import.meta.url);
const previous = JSON.parse(await readFile(path, "utf8"));
let next = { ...previous, checkedAtUtc: new Date().toISOString() };
let failed = false;
try {
  const r = await fetch(previous.sourceUrl, {
    signal: AbortSignal.timeout(20000),
    headers: { "User-Agent": "SpaceTechRadar/1.0" },
  });
  if (!r.ok) throw Error("Source HTTP " + r.status);
  const html = await r.text();
  if (html.length > 4000000) throw Error("Source too large");
  const text = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/g, " ");
  const date = text.match(
    /As of ([A-Za-z]+ \d{1,2}, 2026), the world had conducted ([\d,]+) orbital launch attempts/,
  );
  const sx = text.match(/SpaceX flew ([\d,]+) of them/);
  const china = text.match(
    /counts ([\d,]+) orbital launch attempts from China through ([A-Za-z]+ \d{1,2}, 2026)/,
  );
  if (!date || !sx || !china) throw Error("Source format changed; retaining verified numbers");
  const asOf = new Date(date[1] + " 00:00:00 UTC").toISOString().slice(0, 10);
  if (new Date(china[2] + " 00:00:00 UTC").toISOString().slice(0, 10) !== asOf)
    throw Error("Mismatched source cutoffs");
  const orbitalAttempts = Number(date[2].replaceAll(",", "")),
    spacexAttempts = Number(sx[1].replaceAll(",", "")),
    chinaAttempts = Number(china[1].replaceAll(",", ""));
  if (
    asOf < previous.asOf ||
    asOf > new Date().toISOString().slice(0, 10) ||
    orbitalAttempts < previous.orbitalAttempts ||
    spacexAttempts < previous.spacexAttempts ||
    chinaAttempts < previous.chinaAttempts ||
    spacexAttempts + chinaAttempts > orbitalAttempts
  )
    throw Error("Inconsistent totals; retaining prior snapshot");
  next = {
    ...next,
    asOf,
    orbitalAttempts,
    spacexAttempts,
    chinaAttempts,
    status: asOf === previous.asOf ? "source_unchanged" : "updated",
  };
} catch (e) {
  failed = true;
  next.status = "error";
  console.error(e.message);
}
await writeFile(new URL(path.href + ".tmp"), JSON.stringify(next, null, 2) + "\n");
await rename(new URL(path.href + ".tmp"), path);
console.log(JSON.stringify(next));
if (failed) process.exitCode = 1;
