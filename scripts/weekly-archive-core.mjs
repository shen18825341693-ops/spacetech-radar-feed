// Weekly archive: one file per ISO week (Monday–Sunday, UTC) with the completed launches and the
// official headlines published that week (first-seen date when a headline has no usable publication
// date). The recent-launches and news feeds only hold the last few
// weeks, so each run merges into the stored week files instead of rebuilding them; nothing already
// archived is lost when it ages out of those feeds.

const DAY = 86400000;
const FINISHED = new Set(["success", "failure", "partial"]);
export const MAX_NEWS = 40;

/** ISO week of a date: { id: "2026-w49", fromDate: "2026-11-30", toDate: "2026-12-06" }. */
export function isoWeek(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  const monday = new Date(d.getTime() - dow * DAY);
  const thursday = new Date(monday.getTime() + 3 * DAY);
  const year = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const week1 = new Date(jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * DAY);
  const n = Math.round((monday - week1) / (7 * DAY)) + 1;
  return {
    id: `${year}-w${String(n).padStart(2, "0")}`,
    fromDate: monday.toISOString().slice(0, 10),
    toDate: new Date(monday.getTime() + 6 * DAY).toISOString().slice(0, 10),
  };
}

export const WEEK_ID = /^\d{4}-w\d{2}$/;

const pickNews = (i) => ({
  id: i.id,
  url: i.url,
  title: i.title,
  sourceId: i.sourceId,
  track: i.track,
  entityIds: i.entityIds ?? [],
  publishedDate: i.publishedDate ?? null,
  ...(i.dateKind ? { dateKind: i.dateKind } : {}),
  ...(i.missionPhase ? { missionPhase: i.missionPhase } : {}),
  firstSeenAtUtc: i.firstSeenAtUtc,
});

const byId = (list) => new Map(list.map((x) => [x.id, x]));

/**
 * The day a headline belongs to: its publication date when it is a real date that is not in the
 * future, otherwise the day it was first seen. A source that is crawled for the first time hands over
 * its whole back catalogue at once; filing by first-seen date would pile all of it into one week.
 */
export function newsDay(item, today) {
  const p = item.publishedDate;
  return typeof p === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p) && p <= today ? p : item.firstSeenAtUtc.slice(0, 10);
}

/**
 * Week files to write. `stored` maps week id → existing file. A week that has no file yet is only
 * started when the feeds cover all of it (its Monday is on or after the oldest launch in the feed),
 * so a half-covered first week is never published as if it were complete.
 */
export function buildArchive(recent, news, stored, now = new Date()) {
  const launches = (recent?.launches ?? []).filter((l) => FINISHED.has(l.outcome) && l.utc);
  const items = (news?.items ?? []).filter((i) => i?.id && i.url && i.title && i.firstSeenAtUtc);
  const oldest = launches.map((l) => l.utc.slice(0, 10)).sort()[0];
  const today = now.toISOString().slice(0, 10);
  const weeks = new Map();
  const slot = (week) => {
    if (!weeks.has(week.id)) {
      const prev = stored[week.id];
      if (!prev && (!oldest || week.fromDate < oldest)) return null;
      weeks.set(week.id, {
        week: week.id,
        fromDate: week.fromDate,
        toDate: week.toDate,
        launches: byId(prev?.launches ?? []),
        news: new Map(),
      });
    }
    return weeks.get(week.id);
  };
  for (const w of Object.values(stored)) slot({ id: w.week, fromDate: w.fromDate, toDate: w.toDate }); // re-file stored weeks too
  for (const l of launches) slot(isoWeek(new Date(l.utc)))?.launches.set(l.id, l);
  // Headlines are re-filed from scratch each run: everything already archived plus the current feed
  // (the feed's copy wins), each into the week it was published, so earlier misfiled items move out.
  const allNews = byId([
    ...Object.values(stored).flatMap((w) => w.news ?? []).filter((i) => i?.id && i.firstSeenAtUtc),
    ...items.map(pickNews),
  ]);
  for (const i of allNews.values()) slot(isoWeek(new Date(newsDay(i, today) + "T12:00:00Z")))?.news.set(i.id, pickNews(i));
  slot(isoWeek(now)); // the current week always exists once the feed covers it
  const out = {};
  for (const w of weeks.values()) {
    out[w.week] = {
      week: w.week,
      fromDate: w.fromDate,
      toDate: w.toDate,
      final: w.toDate < today,
      updatedAtUtc: now.toISOString(),
      launches: [...w.launches.values()].sort((a, b) => b.utc.localeCompare(a.utc)),
      news: [...w.news.values()].sort((a, b) => newsDay(b, today).localeCompare(newsDay(a, today)) || b.firstSeenAtUtc.localeCompare(a.firstSeenAtUtc)).slice(0, MAX_NEWS),
    };
  }
  return out;
}

/** Index of every stored week, newest first. */
export function buildIndex(files, now = new Date()) {
  const weeks = Object.values(files)
    .filter((w) => WEEK_ID.test(w.week))
    .map((w) => ({
      week: w.week,
      fromDate: w.fromDate,
      toDate: w.toDate,
      final: w.final,
      launches: w.launches.length,
      success: w.launches.filter((l) => l.outcome === "success").length,
    }))
    .sort((a, b) => b.week.localeCompare(a.week));
  return { generatedAtUtc: now.toISOString(), weeks };
}
