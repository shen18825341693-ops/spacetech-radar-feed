// Weekly archive: one file per ISO week (Monday–Sunday, UTC) with the completed launches and the
// official headlines first seen that week. The recent-launches and news feeds only hold the last few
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
        news: byId(prev?.news ?? []),
      });
    }
    return weeks.get(week.id);
  };
  for (const l of launches) slot(isoWeek(new Date(l.utc)))?.launches.set(l.id, l);
  for (const i of items) slot(isoWeek(new Date(i.firstSeenAtUtc)))?.news.set(i.id, pickNews(i));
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
      news: [...w.news.values()].sort((a, b) => b.firstSeenAtUtc.localeCompare(a.firstSeenAtUtc)).slice(0, MAX_NEWS),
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
