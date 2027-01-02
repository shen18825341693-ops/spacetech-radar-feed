import { buildCards } from "./news/evidence-lifecycle.mjs";
import { retainNewsCoverage, sourceCoverage, hasCachedCoverage, verifiedHeadlines } from "./news/coverage.mjs";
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
const manualRows = JSON.parse(await readFile(root + "scripts/news/verified-headlines.json", "utf8"));
const manual = verifiedHeadlines(manualRows, config, now);
const agent = "SpaceTechRadar/1.0 (+https://github.com/shen18825341693-ops/spacetech-radar)";
const secContact = process.env.SEC_EDGAR_CONTACT?.trim();
const secAgent = secContact && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(secContact)
  ? `SpaceTech Radar ${secContact}`
  : null;
const robots = new Map();
async function request(url, headers = {}, maxBytes = 3000000, redirect = "follow") {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, {
        headers: { "User-Agent": agent, ...headers },
        signal: AbortSignal.timeout(16000),
        redirect,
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
async function allowed(url, requestAgent = agent) {
  const origin = new URL(url).origin;
  if (!robots.has(origin))
    robots.set(
      origin,
      (async () => {
        try {
          return (await request(origin + "/robots.txt", { "User-Agent": requestAgent })).text;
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
      { input: JSON.stringify({ text, agent: requestAgent, url }), encoding: "utf8" },
    ),
  );
}
const adapterRevision = createHash("sha256")
  .update(JSON.stringify(config))
  .update(await readFile(root + "scripts/news/parse-source.py"))
  .update(await readFile(root + "scripts/news/evidence.py"))
  .update(await readFile(root + "scripts/news/coverage.mjs"))
  .update(await readFile(root + "src/lib/ingest.ts"))
  .update(await readFile(fileURLToPath(import.meta.url)))
  .digest("hex");
const oldSources = new Map((previous?.sources || []).map((s) => [s.id, s]));
const incoming = [];
const evidencePath = root + "public/data/editorial-evidence.v1.json";
const evidenceSources = new Set(["nasa", "esa"]);
let priorCards = [];
try {
  const prior = JSON.parse(await readFile(evidencePath, "utf8"));
  if (prior.schemaVersion === 1 && prior.newsCheckedAtUtc === previous?.checkedAtUtc && Array.isArray(prior.cards)) priorCards = prior.cards;
} catch {}
const newCards = new Map();
const unchangedEvidenceSources = new Set();
const targeted = [
  ["cnsa", "https://www.cnsa.gov.cn/n6758823/n6758838/index.html", "国家航天局要闻缺口及发布日期复核"],
  ["galactic-energy", "https://www.galactic-energy.cn/", "星河动力公开公告覆盖复核"],
  ["skyroot", "https://www.skyroot.in/newsroom", "官网链接及原文日期复核"],
  ["isro", "https://www.isro.gov.in/", "ISRO公开公告覆盖复核"],
  ["rocket-lab-newsroom", "https://www.sec.gov/edgar/browse/?CIK=1819994", "投资者公告、财报与合同补核"],
  ["spacex-investor", "https://www.sec.gov/edgar/search/", "监管披露补核；投资者列表未稳定解析"],
  ["spacex-sec", "https://ir.spacex.com/updates/", "SEC 仅覆盖监管披露；投资者活动另核"],
  ["china-rocket", "https://calt.spacechina.com/n482/n2653/index.html", "捷龙原始任务及发布日期补核"],
  ["blue-origin", "https://www.blueorigin.com/news", "官网限流，合作任务查 NASA"],
  ["roscosmos", "https://www.nasa.gov/blogs/spacestation/", "仅覆盖国际空间站合作任务"],
  ["expace", "https://kjj.wuhan.gov.cn/xwzx_8/kjspxw/202612/t20261209_2891729.html", "快舟官方稳定入口待核实"],
];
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
    const requestAgent = ["spacex-sec", "rocket-lab-sec"].includes(source.id) ? secAgent : agent;
    if (!requestAgent) throw Error("SEC_EDGAR_CONTACT must be a monitored email address");
    if (!(await allowed(source.url, requestAgent))) throw Error("robots.txt disallows this path");
    const headers = { "User-Agent": requestAgent };
    const canReuse = old?.status === "ok" && old.adapterRevision === adapterRevision &&
      hasCachedCoverage(source.id, previous?.items ?? []) &&
      (!evidenceSources.has(source.id) || priorCards.some(card => card?.sourceId === source.id));
    if (canReuse && old?.etag) headers["If-None-Match"] = old.etag;
    if (canReuse && old?.lastModified)
      headers["If-Modified-Since"] = old.lastModified;
    const r = await request(source.url, headers, Math.min(source.maxBytes || 3000000, 8000000),
      ["china-rocket", "spacex-sec", "rocket-lab-sec", "rocket-lab-newsroom"].includes(source.id) ? "error" : "follow");
    if (r.notModified && (!canReuse || !old?.lastSuccessAtUtc))
      throw Error("304 without a saved successful result");
    if (r.notModified && evidenceSources.has(source.id)) unchangedEvidenceSources.add(source.id);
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
      let detailBudget = 2;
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
        if (["china-rocket", "cnsa"].includes(source.id) && !entry.publishedDate && detailBudget > 0) {
          const known = previous?.items.find(item => item.sourceId === source.id && item.url === url);
          if (known?.publishedDate) entry.publishedDate = known.publishedDate;
          else {
            detailBudget--;
            try {
              if (await allowed(url)) {
                const detail = await request(url, {}, 500000, "error");
                const date = source.id === "cnsa"
                  ? /发布时间[：:]\s*(20\d{2})[-年](\d{1,2})[-月](\d{1,2})/.exec(detail.text)
                  : /日期[：:]\s*(20\d{2})年(\d{2})月(\d{2})日/.exec(detail.text);
                if (date) entry.publishedDate = [date[1],date[2].padStart(2,"0"),date[3].padStart(2,"0")].join("-");
              }
            } catch { /* A listing without a verified year remains undated. */ }
          }
        }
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
        if (evidenceSources.has(source.id) && entry.evidence) {
          const { facts, assets } = entry.evidence;
          if (facts.length || assets.length) newCards.set(url, {
            sourceId: source.id, url, title, publishedDate: item.publishedDate,
            rssUrl: r.url, extractedAtUtc: now,
            verification: "publisher_extract_unverified", facts, assets,
          });
        }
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
// Manual official links only fill missing or undated entries, never overwrite a dated automatic result.
const merged = mergeNewsItems(previous?.items ?? [], incoming);
const byUrl = new Map(merged.map(item => [item.url, item]));
const gaps = manual.filter(item => !byUrl.get(item.url)?.publishedDate);
const items = retainNewsCoverage(mergeNewsItems(merged, gaps));
const enrichedResults = results.map((source) => {
  const saved = items.filter((item) => item.sourceId === source.id);
  return {
    ...sourceCoverage(source, saved),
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
const good = enrichedResults.filter((s) => s.status === "ok").length;
const previousUrls = new Set((previous?.items ?? []).map(item => normalizeNewsUrl(item.url)));
const addedCount = items.filter(item => !previousUrls.has(item.url)).length;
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
const resultById = new Map(enrichedResults.map(source => [source.id, source]));
const cards = buildCards({
  items, sources: enrichedResults, collected: newCards, previous: priorCards,
  unchanged: unchangedEvidenceSources, now,
});
let priorDiagnostics = [];
try {
  const prior = JSON.parse(await readFile(evidencePath, "utf8"));
  if (Array.isArray(prior.diagnostics)) priorDiagnostics = prior.diagnostics;
} catch {}
const diagnostics = targeted.map(([sourceId, url, gap]) => {
  const current = resultById.get(sourceId);
  const prior = oldSources.get(sourceId);
  const status = current?.status ?? "unknown";
  const reason = current?.reason ?? null;
  return { sourceId, url, gap, status, reason, lastAttemptAtUtc: current?.lastAttemptAtUtc ?? null,
    lastSuccessAtUtc: current?.lastSuccessAtUtc ?? null,
    errorType: status === "paused" ? "paused" : status !== "error" ? null :
      /429/.test(reason) ? "rate_limit" : /403|disallows/.test(reason) ? "access" :
        /No matching|parser|Coverage gap/.test(reason) ? "parse" : "fetch",
    previousStatus: prior?.status ?? null,
    lastNewItemAtUtc: enrichedResults.find(source => source.id === sourceId)?.lastNewItemAtUtc ?? null,
    consecutiveFailures: status === "error" ?
      1 + (priorDiagnostics.find(row => row.sourceId === sourceId)?.consecutiveFailures ?? 0) : 0 };
});
await writeFile(evidencePath + ".tmp", JSON.stringify({
  schemaVersion: 1, generatedAtUtc: now, newsCheckedAtUtc: now, cards, diagnostics,
}, null, 2) + "\n");
await rename(evidencePath + ".tmp", evidencePath);
console.log(
  JSON.stringify(
    {
      checkedAtUtc: now,
      successfulSources: good,
      attemptedSources: results.filter((s) => s.status !== "paused").length,
      items: items.length,
      added: addedCount,
      failed: enrichedResults
        .filter((s) => s.status === "error")
        .map((s) => ({ id: s.id, reason: s.reason })),
    },
    null,
    2,
  ),
);
if (!good) process.exitCode = 1;
