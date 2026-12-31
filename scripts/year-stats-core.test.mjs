import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { annualTarget, evaluateAnnualSnapshot, summarizeLaunches, validateSnapshot } from './year-stats-core.mjs';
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

const snapshot = {asOf:'2026-11-29', orbitalAttempts:1, spacexAttempts:1, chinaAttempts:0};
const clock = new Date('2026-12-01T10:00:00Z');
const confirmed = {...row(1,121,'US'), net:'2026-11-29T04:22:05Z'};
const pending = {...row(2,88,'CN'), status:{id:9}};

test('retains the prior snapshot while a recent orbital result is pending', () => {
  for (const id of [1,2,5,6,8,9]) {
    assert.deepEqual(evaluateAnnualSnapshot([confirmed, {...pending, status:{id}}], snapshot, clock), {pendingLaunchCount:1});
  }
  assert.deepEqual(evaluateAnnualSnapshot([confirmed, {...pending, status:{id:7}}], snapshot, clock), {
    totals:{asOf:'2026-11-30', orbitalAttempts:2, spacexAttempts:1, chinaAttempts:1},
  });
  assert.equal(snapshot.asOf, '2026-11-29');
});

test('alerts on stale, reverted or unknown statuses and invalid records even while waiting', () => {
  assert.throws(() => evaluateAnnualSnapshot([confirmed, pending], snapshot, new Date('2026-12-02T04:22:05Z')), /48 hours/);
  assert.throws(() => evaluateAnnualSnapshot([{...confirmed, status:{id:6}}, pending], snapshot, clock), /no longer final/);
  assert.throws(() => evaluateAnnualSnapshot([confirmed, {...pending, status:{id:99}}], snapshot, clock), /Unknown/);
  assert.throws(() => evaluateAnnualSnapshot([confirmed, pending, pending], snapshot, clock), /Duplicate/);
  assert.throws(() => evaluateAnnualSnapshot([confirmed, {...pending, orbital_launch_attempt_count_year:3}], snapshot, clock), /Incomplete/);
  assert.throws(() => evaluateAnnualSnapshot([confirmed, {...pending, pad:null}], snapshot, clock), /attribution/);
});

test('sync CLI exits cleanly for pending, updates on final result and fails on HTTP errors', async () => {
  const root = await mkdtemp(join(tmpdir(), 'year-stats-test-'));
  try {
    const scripts = join(root, 'scripts');
    const data = join(root, 'public', 'data');
    await Promise.all([mkdir(scripts), mkdir(data, {recursive:true})]);
    for (const file of ['sync-year-stats.mjs', 'year-stats-core.mjs', 'fetch-json.mjs'])
      await cp(new URL(file, import.meta.url), join(scripts, file));
    const path = join(data, 'year-stats.json');
    const stub = join(root, 'source-fixture.mjs');
    await writeFile(path, JSON.stringify(snapshot));
    await writeFile(stub, [
      'const $Date = Date;',
      'globalThis.Date = class extends $Date { constructor(...args) { super(...(args.length ? args : [process.env.TEST_NOW])); } };',
      'globalThis.fetch = async () => process.env.TEST_HTTP_ERROR ? new Response(null, {status:503}) : Response.json(JSON.parse(process.env.TEST_SOURCE));',
    ].join('\n'));
    const run = (results, httpError = '') => spawnSync(process.execPath,
      ['--import', stub, join(scripts, 'sync-year-stats.mjs')],
      {encoding:'utf8', env:{...process.env, TEST_NOW:clock.toISOString(), TEST_SOURCE:JSON.stringify({count:results.length, results, next:null}), TEST_HTTP_ERROR:httpError}});
    const read = async () => JSON.parse(await readFile(path, 'utf8'));

    const waiting = run([confirmed, pending]);
    assert.equal(waiting.status, 0, waiting.stderr);
    assert.match(waiting.stdout, /retained the last verified snapshot/);
    const retained = await read();
    for (const [key, value] of Object.entries(snapshot)) assert.equal(retained[key], value);
    assert.equal(retained.status, 'source_unchanged');
    assert.equal(retained.pendingLaunchCount, 1);

    const failure = run([], '1');
    assert.equal(failure.status, 1, failure.stderr);
    assert.match(failure.stderr, /HTTP 503/);
    assert.equal((await read()).status, 'error');
    assert.equal((await read()).orbitalAttempts, snapshot.orbitalAttempts);

    const final = run([confirmed, {...pending, status:{id:3}}]);
    assert.equal(final.status, 0, final.stderr);
    const updated = await read();
    assert.equal(updated.status, 'updated');
    assert.equal(updated.asOf, '2026-11-30');
    assert.equal(updated.orbitalAttempts, 2);
    assert.equal(updated.pendingLaunchCount, undefined);
  } finally {
    await rm(root, {recursive:true, force:true});
  }
});

test('finalizes the prior UTC year before rolling over, even if its closing refresh was missed', () => {
  const prior = {...snapshot, asOf:'2026-12-30'};
  assert.deepEqual(annualTarget(prior,new Date('2027-01-01T00:43:00Z')),{year:2026,asOf:'2026-12-31'});
  assert.deepEqual(annualTarget(prior,new Date('2027-01-02T00:43:00Z')),{year:2026,asOf:'2026-12-31'});
  assert.deepEqual(annualTarget({...prior,asOf:'2026-12-31'},new Date('2027-01-02T00:43:00Z')),{year:2027,asOf:'2027-01-01'});
  const blank = {asOf:'2027-01-01',orbitalAttempts:0,spacexAttempts:0,chinaAttempts:0};
  const now = new Date('2027-01-02T00:43:00Z');
  assert.deepEqual(evaluateAnnualSnapshot([],blank,now).totals,blank);
  assert.deepEqual(evaluateAnnualSnapshot([{...row(1,121,'US'),net:'2027-01-01T05:00:00Z'}],blank,now).totals,
    {...blank,orbitalAttempts:1,spacexAttempts:1});
  assert.throws(()=>evaluateAnnualSnapshot([row(1,121,'US')],blank,now), /Date outside cutoff/);
});
test('rollover CLI stores 2026 finals and resets counters only after a complete 2027 source read', async () => {
  const root = await mkdtemp(join(tmpdir(), 'year-rollover-test-'));
  try {
    const scripts = join(root,'scripts'), data = join(root,'public','data');
    await Promise.all([mkdir(scripts),mkdir(data,{recursive:true})]);
    for (const file of ['sync-year-stats.mjs','year-stats-core.mjs','fetch-json.mjs']) await cp(new URL(file,import.meta.url),join(scripts,file));
    const path = join(data,'year-stats.json'), stub = join(root,'source-fixture.mjs');
    const final = {year:2026,asOf:'2026-12-31',orbitalAttempts:309,spacexAttempts:139,chinaAttempts:99,status:'updated'};
    await writeFile(path,JSON.stringify(final));
    await writeFile(stub,[
      'const $Date=Date;',
      'globalThis.Date=class extends $Date {constructor(...args){super(...(args.length?args:[process.env.TEST_NOW]));}};',
      'globalThis.fetch=async (url)=>{if(!url.includes("net__gte=2027-01-01")||!url.includes("net__lt=2027-01-02")) throw Error("Wrong cutoff"); return Response.json({count:0,results:[],next:null});};',
    ].join('\n'));
    const run=spawnSync(process.execPath,['--import',stub,join(scripts,'sync-year-stats.mjs')],{encoding:'utf8',env:{...process.env,TEST_NOW:'2027-01-02T00:43:00Z'}});
    assert.equal(run.status,0,run.stderr);
    const next=JSON.parse(await readFile(path,'utf8'));
    assert.equal(next.year,2027); assert.equal(next.asOf,'2027-01-01');
    assert.equal(next.orbitalAttempts,0); assert.deepEqual(next.history['2026'],final);
  } finally {await rm(root,{recursive:true,force:true});}
});
