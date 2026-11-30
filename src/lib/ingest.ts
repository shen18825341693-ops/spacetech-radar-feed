/** Preserve case-sensitive article paths; remove only known tracking parameters. */
export function normalizeNewsUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error("HTTPS news sources required");
  if (!(url.hostname === "www.spacex.com" && url.pathname.replace(/\/$/, "") === "/updates"))
    url.hash = "";
  for (const key of [...url.searchParams.keys()])
    if (/^(utm_|fbclid$|gclid$|hsLang$|lang$)/i.test(key)) url.searchParams.delete(key);
  url.searchParams.sort();
  return url.href.replace(/\/$/, "");
}

export function mergeNewsItems(
  existing: import("../data/schema").NewsItem[],
  incoming: Omit<import("../data/schema").NewsItem, "id">[],
): import("../data/schema").NewsItem[] {
  const items = new Map(existing.map((item) => [normalizeNewsUrl(item.url), item]));
  for (const item of incoming) {
    const url = normalizeNewsUrl(item.url);
    const old = items.get(url);
    items.set(url, {
      ...item,
      url,
      id: old?.id ?? url,
      firstSeenAtUtc: old?.firstSeenAtUtc ?? item.firstSeenAtUtc,
    });
  }
  return [...items.values()].sort(
    (a, b) =>
      (b.publishedDate ?? "").localeCompare(a.publishedDate ?? "") ||
      b.firstSeenAtUtc.localeCompare(a.firstSeenAtUtc) ||
      a.url.localeCompare(b.url),
  );
}

/** Rank every parsed candidate before applying per-source limits; publisher order is arbitrary. */
export function selectNewsCandidates(
  incoming: Omit<import("../data/schema").NewsItem, "id">[],
  limit = 20,
) {
  return mergeNewsItems([], incoming).slice(0, limit);
}
