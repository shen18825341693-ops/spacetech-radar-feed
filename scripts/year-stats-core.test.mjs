import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeLaunches, validateSnapshot } from './year-stats-core.mjs';
const row = (n, provider, country) => ({ id: 'l'+n, net: '2026-11-30T04:22:05Z', orbital_launch_attempt_count_year: n, status: {id: 3}, launch_service_provider: {id: provider}, pad: {country: {alpha_2_code: country}} });
test('counts failed orbital attempts, excludes suborbital and attributes sea pads to CN', () => {
  const failed = {...row(2, 88, 'CN'), status: {id: 4}};
  assert.deepEqual(summarizeLaunches([row(1,121,'US'), failed, row(null,121,'US')], '2026-11-30'), {asOf:'2026-11-30',orbitalAttempts:2,spacexAttempts:1,chinaAttempts:1});
});
test('rejects duplicate, missing sequence, pending result and out-of-cutoff launches', () => {
  for (const rows of [[row(1,121,'US'),row(1,121,'US')], [row(2,121,'US')], [{...row(1,121,'US'),status:{id:1}}], [{...row(1,121,'US'),net:'2026-12-01T00:00:00Z'}]]) assert.throws(() => summarizeLaunches(rows,'2026-11-30'));
});
test('rejects rollbacks, unfinished cutoffs and contradictory totals without mutating prior snapshot', () => {
  const old = {asOf:'2026-11-18', orbitalAttempts:267,spacexAttempts:125,chinaAttempts:81};
  for(const next of [{...old,asOf:'2026-11-17'},{...old,asOf:'2026-12-01'},{...old,spacexAttempts:124},{...old,chinaAttempts:200}]) assert.throws(() => validateSnapshot(next,old,'2026-12-01'));
  assert.equal(old.asOf,'2026-11-18');
});
