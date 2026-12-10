import { isDeepStrictEqual } from "node:util";

/** A 304 confirms the last representation. A 200 must supply evidence again. */
export function buildCards({ items, sources, collected, previous, unchanged, now }) {
  const sourceById = new Map(sources.map(source => [source.id, source]));
  const previousByUrl = new Map(previous.filter(Boolean).map(card => [card.url, card]));
  return items.flatMap(item => {
    const source = sourceById.get(item.sourceId);
    if (source?.status !== "ok" || source.lastSuccessAtUtc !== now) return [];
    const prior = previousByUrl.get(item.url);
    const matches = prior?.sourceId === item.sourceId && prior.title === item.title &&
      prior.publishedDate === item.publishedDate &&
      Number.isFinite(Date.parse(prior.extractedAtUtc)) && Date.parse(prior.extractedAtUtc) <= Date.parse(now);
    const current = collected.get(item.url);
    const supplied = current?.sourceId === item.sourceId && current.title === item.title &&
      current.publishedDate === item.publishedDate;
    if (!supplied && !(matches && unchanged.has(item.sourceId))) return [];
    const reuse = matches && (!supplied || (
      prior.rssUrl === current.rssUrl && isDeepStrictEqual(prior.facts, current.facts) &&
      isDeepStrictEqual(prior.assets, current.assets)
    ));
    const card = reuse ? prior : current;
    return [{ ...card, sourceCheckedAtUtc: source.lastSuccessAtUtc }];
  }).slice(0, 40);
}
