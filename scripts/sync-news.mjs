import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { normalizeNewsUrl, mergeNewsItems, selectNewsCandidates } from "../src/lib/ingest.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const config = JSON.parse(await readFile(root + "data/news-sources.json", "utf8"));
const output = root + "public/data/official-news.json";
let previous;
try {
  previous = JSON.parse(await readFile(output, "utf8"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
if (previous && (previous.schemaVersion !== 1 || !Array.isArray(previous.items)))
  throw Error("Refusing to overwrite an invalid existing dataset");
const now = new Date().toISOString();
const agent = "SpaceTechRadar/1.0 (+https://github.com/shen18825341693-ops/spacetech-radar)";
const robots = new Map();
async function request(url, headers = {}, maxBytes = 3000000) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, {
        headers: { "User-Agent": agent, ...headers },
        signal: AbortSignal.timeout(16000),
      });
      if (r.status === 304) return { notModified: true, headers: r.headers, url: r.url };
      if (!r.ok) {
        const error = Error("HTTP " + r.status);
        const after = r.headers.get("retry-after");
        error.retryAfter = after ? (/^\d+$/.test(after) ? Number(after) * 1000 : Math.max(0, Date.parse(after) - Date.now())) : 0;
        await r.body?.cancel();
        throw error;
      }
      const b = await r.arrayBuffer();
      if (b.byteLength > maxBytes) throw Error("Source exceeds configured size limit");
      const charset =
        r.headers.get("content-type")?.match(/charset=["']?([^;"' ]+)/i)?.[1] || "utf-8";
      return { text: new TextDecoder(charset).decode(b), headers: r.headers, url: r.url };
    } catch (e) {
      if (attempt || (/HTTP 4\d\d/.test(e.message) && !/HTTP (?:408|429)/.test(e.message)) || e.retryAfter > 30000) throw e;
      await new Promise((resolve) => setTimeout(resolve, Math.max(1000, e.retryAfter || 0)));
    }
  }
}
async function allowed(url) {
  const origin = new URL(url).origin;
  if (!robots.has(origin))
    robots.set(
      origin,
      (async () => {
        try {
          return (await request(origin + "/robots.txt")).text;
        } catch (e) {
          if (/HTTP 404/.test(e.message)) return "";
          throw Error("robots.txt unavailable: " + e.message);
        }
      })(),
    );
  const text = await robots.get(origin);
  return JSON.parse(
    execFileSync(
      "python3",
      [
        "-c",
        'import json,sys,urllib.robotparser;p=json.load(sys.stdin);r=urllib.robotparser.RobotFileParser();r.parse(p["text"].splitlines());print(json.dumps(r.can_fetch(p["agent"],p["url"])))',
      ],
      { input: JSON.stringify({ text, agent, url }), encoding: "utf8" },
    ),
  );
}
const adapterRevision = createHash("sha256")
  .update(JSON.stringify(config))
  .update(await readFile(root + "scripts/news/parse-source.py"))
  .update(await readFile(root + "src/lib/ingest.ts"))
  .update(await readFile(fileURLToPath(import.meta.url)))
  .digest("hex");
const oldSources = new Map((previous?.sources || []).map((s) => [s.id, s]));
const incoming = [];
async function check(source) {
  const old = oldSources.get(source.id);
  const base = {
    id: source.id,
    name: source.name,
    track: source.track,
    entityIds: source.entityIds,
    url: source.url,
    ...(source.coverage ? { coverage: source.coverage } : {}),
    ...(source.dateKind ? { dateKind: source.dateKind } : {}),
    lastAttemptAtUtc: now,
    lastSuccessAtUtc: old?.lastSuccessAtUtc ?? null,
  };
  if (source.enabled === false)
    return {
      ...base,
      status: "paused",
      reason: source.reason,
      lastAttemptAtUtc: old?.lastAttemptAtUtc ?? null,
    };
  try {
    if (!(await allowed(source.url))) throw Error("robots.txt disallows this path");
    const headers = {};
    if (old?.adapterRevision === adapterRevision && old?.etag) headers["If-None-Match"] = old.etag;
    if (old?.adapterRevision === adapterRevision && old?.lastModified)
      headers["If-Modified-Since"] = old.lastModified;
    const r = await request(source.url, headers, Math.min(source.maxBytes || 3000000, 8000000));
    if (r.notModified && !old?.lastSuccessAtUtc)
      throw Error("304 without a saved successful result");
    if (!r.notModified) {
      if (!source.hosts.includes(new URL(r.url).hostname.replace(/^www\./, "")))
        throw Error("Unexpected redirect host");
      const parsed = JSON.parse(
        execFileSync("python3", [root + "scripts/news/parse-source.py"], {
          input: JSON.stringify({ kind: source.kind, text: r.text }),
          encoding: "utf8",
          maxBuffer: 4000000,
        }),
      );
      const selected = new Map();
      for (const entry of parsed) {
        let url;
        try {
          url = normalizeNewsUrl(new URL(entry.url, r.url).href);
        } catch {
          continue;
        }
        if (!source.hosts.includes(new URL(url).hostname.replace(/^www\./, ""))) continue;
        if (!new RegExp(source.articlePattern, "i").test(url)) continue;
        let title = entry.title.trim();
        if (
          title.length < 12 ||
          title.length > 400 ||
          /^(read more|full story|learn more|image|skip to)/i.test(title)
        )
          continue;
        if (source.titlePattern && !new RegExp(source.titlePattern, "i").test(title)) continue;
        if (
          entry.publishedDate &&
          (entry.publishedDate >
            (entry.dateKind === "mission"
              ? new Date(Date.parse(now) + 31 * 86400000).toISOString().slice(0, 10)
              : now.slice(0, 10)) ||
            entry.publishedDate < "2024-01-01")
        )
          continue;
        const item = {
          url,
          title,
          publishedDate: entry.publishedDate ?? null,
          ...(entry.dateKind === "mission"
            ? { dateKind: "mission", missionPhase: entry.missionPhase }
            : {}),
          sourceId: source.id,
          track: source.track,
          entityIds: source.entityIds,
          firstSeenAtUtc: now,
        };
        // Prefer complete non-truncated headlines over carousel duplicates.
        const prior = selected.get(url);
        if (!prior || (/\.\.\.|…/.test(prior.title) && !/\.\.\.|…/.test(title)))
          selected.set(url, item);
      }
      if (!selected.size) throw Error("No matching headlines; parser or access needs review");
      incoming.push(...selectNewsCandidates([...selected.values()], source.limit || 20));
    }
    return {
      ...base,
      adapterRevision,
      status: "ok",
      reason: null,
      lastSuccessAtUtc: now,
      etag: r.headers.get("etag") || old?.etag || null,
      lastModified: r.headers.get("last-modified") || old?.lastModified || null,
    };
  } catch (e) {
    return {
      ...base,
      status: "error",
      reason: String(e.message).slice(0, 160),
      etag: old?.etag ?? null,
      lastModified: old?.lastModified ?? null,
    };
  }
}
// Modest concurrency and bounded requests avoid hammering publisher sites.
const results = Array(config.length);
let index = 0;
await Promise.all(
  Array.from({ length: 5 }, async () => {
    while (index < config.length) {
      const i = index++;
      results[i] = await check(config[i]);
    }
  }),
);
const items = mergeNewsItems(previous?.items ?? [], incoming).slice(0, 500);
const good = results.filter((s) => s.status === "ok").length;
const enrichedResults = results.map((source) => {
  const saved = items.filter((item) => item.sourceId === source.id);
  return {
    ...source,
    collectedCount: saved.length,
    newestItemDate:
      saved
        .map((item) => item.publishedDate || "")
        .sort()
        .at(-1) || null,
    lastNewItemAtUtc:
      saved
        .map((item) => item.firstSeenAtUtc)
        .sort()
        .at(-1) || null,
  };
});
const addedCount = items.filter((item) => item.firstSeenAtUtc === now).length;
const lastNewItemAtUtc =
  items
    .map((item) => item.firstSeenAtUtc)
    .sort()
    .at(-1) || null;
const data = {
  schemaVersion: 1,
  checkedAtUtc: now,
  lastSuccessfulCheckAtUtc: good ? now : (previous?.lastSuccessfulCheckAtUtc ?? null),
  status:
    good === results.filter((s) => s.status !== "paused").length
      ? "ok"
      : good
        ? "partial"
        : "error",
  cadenceHours: 1,
  sources: enrichedResults,
  addedCount,
  lastNewItemAtUtc,
  items,
};
await mkdir(root + "public/data", { recursive: true });
await writeFile(output + ".tmp", JSON.stringify(data, null, 2) + "\n");
await rename(output + ".tmp", output);
console.log(
  JSON.stringify(
    {
      checkedAtUtc: now,
      successfulSources: good,
      attemptedSources: results.filter((s) => s.status !== "paused").length,
      items: items.length,
      added: items.filter((i) => i.firstSeenAtUtc === now).length,
      failed: results
        .filter((s) => s.status === "error")
        .map((s) => ({ id: s.id, reason: s.reason })),
    },
    null,
    2,
  ),
);
if (!good) process.exitCode = 1;
