// Preserve source representation without inventing dates or exceeding the feed limit.
export function retainNewsCoverage(sorted, limit = 500) {
  const representative = new Map();
  for (const item of sorted) {
    const first = representative.get(item.sourceId);
    if (!first || (first.collectionMethod === "manual_verified" && item.collectionMethod !== "manual_verified"))
      representative.set(item.sourceId, item);
  }
  const keep = new Set([...representative.values()].slice(0, limit).map(item => item.url));
  for (const item of sorted) {
    if (keep.size >= limit) break;
    keep.add(item.url);
  }
  return sorted.filter(item => keep.has(item.url));
}

export function sourceCoverage(source, saved) {
  const automatic = saved.filter(item => item.collectionMethod !== "manual_verified");
  const dated = automatic.filter(item => item.publishedDate);
  const coverage = {
    automaticCount: automatic.length,
    manualVerifiedCount: saved.length - automatic.length,
    datedAutomaticCount: dated.length,
  };
  if (source.status !== "ok") return { ...source, ...coverage };
  if (!automatic.length)
    return { ...source, ...coverage, status: "error",
      reason: "Coverage gap: no automatically retained headlines; review cache, parser or retention" };
  if (!dated.length)
    return { ...source, ...coverage,
      reason: "Publication dates unverified; headlines retained but freshness cannot be established" };
  return { ...source, ...coverage };
}

// A 304 cannot recover a source's missing records; require actual retained automatic content.
export function hasCachedCoverage(sourceId, items) {
  return items.some(item => item.sourceId === sourceId && item.collectionMethod !== "manual_verified");
}

// Curated gap-fill records have verified official URLs and dates. They do not imply collector health.
export function verifiedHeadlines(rows, config, now) {
  const sources = new Map(config.map(s => [s.id, s]));
  const urls = new Set();
  return rows.map(row => {
    const source = sources.get(row.sourceId);
    const url = new URL(row.url);
    if (!source || url.protocol !== "https:" ||
        !source.hosts.includes(url.hostname.replace(/^www\./, "")) ||
        !new RegExp(source.articlePattern, "i").test(url.href) ||
        urls.has(url.href) || typeof row.title !== "string" || row.title.length < 12 || row.title.length > 400 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.publishedDate) ||
        !Number.isFinite(Date.parse(row.publishedDate)) || row.publishedDate > now.slice(0, 10) ||
        !Number.isFinite(Date.parse(row.verifiedAtUtc)) || row.verifiedAtUtc > now ||
        row.publishedDate > row.verifiedAtUtc.slice(0, 10))
      throw Error("Invalid manually verified official headline: " + row.sourceId);
    urls.add(url.href);
    return { url: row.url, title: row.title, sourceId: row.sourceId,
      publishedDate: row.publishedDate, track: source.track, entityIds: source.entityIds,
      firstSeenAtUtc: row.verifiedAtUtc, collectionMethod: "manual_verified" };
  });
}
