import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCards } from './evidence-lifecycle.mjs';

const item = { url: 'https://example.org/story', sourceId: 'nasa', title: 'Space mission', publishedDate: '2026-12-09' };
const card = { ...item, extractedAtUtc: '2026-12-10T00:00:00Z', rssUrl: 'https://example.org/rss',
  verification: 'publisher_extract_unverified', facts: [{text:'Publisher statement.', locator:'RSS summary'}], assets: [] };
const now = '2026-12-10T07:00:00Z';
const args = { items: [item], sources: [{id:'nasa',status:'ok',lastSuccessAtUtc:now}],
  collected: new Map(), previous: [card], unchanged: new Set(['nasa']), now };

test('304 retains original extraction beyond six hours while recording actual source success', () => {
  const [result] = buildCards(args);
  assert.equal(result.extractedAtUtc, card.extractedAtUtc);
  assert.equal(result.publishedDate, card.publishedDate);
  assert.equal(result.sourceCheckedAtUtc, now);
});

test('200 replay preserves extraction for identical evidence, replaces revised evidence and expires absent evidence', () => {
  const check = { ...args, unchanged: new Set(), collected: new Map() };
  assert.deepEqual(buildCards(check), []);
  check.collected.set(item.url, {...card, extractedAtUtc: now});
  assert.equal(buildCards(check)[0].extractedAtUtc, card.extractedAtUtc);
  check.collected.set(item.url, {...card, extractedAtUtc: now, facts: []});
  assert.equal(buildCards(check)[0].extractedAtUtc, now);
});

test('failure and title change remove prior evidence', () => {
  assert.deepEqual(buildCards({...args, items:[{...item,title:'Changed'}]}), []);
  assert.deepEqual(buildCards({...args,sources:[{id:'nasa',status:'error',lastSuccessAtUtc:now}]}), []);
});
