import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchJson } from './fetch-json.mjs';
test('retries timeout and transient server failure before reading valid JSON', async () => {
  let calls=0; const waits=[];
  const result=await fetchJson('https://example.test', {sleep:async ms=>waits.push(ms), fetchImpl:async()=>{ calls++; if(calls===1)throw new DOMException('timed out','TimeoutError');if(calls===2)return new Response(null,{status:503});return Response.json({ok:true});}});
  assert.deepEqual(result,{ok:true});assert.equal(calls,3);assert.deepEqual(waits,[1000,2000]);
});
test('honors Retry-After without waiting beyond budget', async () => {
  let calls=0;const waits=[];
  await fetchJson('https://example.test',{sleep:async ms=>waits.push(ms),fetchImpl:async()=>++calls===1?new Response(null,{status:429,headers:{'retry-after':'3'}}):Response.json({})});
  assert.deepEqual(waits,[3000]);
  calls=0;await assert.rejects(()=>fetchJson('https://example.test',{clock:()=>0,deadlineAt:2000,sleep:async()=>assert.fail('must not sleep'),fetchImpl:async()=>{calls++;return new Response(null,{status:429,headers:{'retry-after':'3'}})}}),/429/);assert.equal(calls,1);
});
test('does not retry permanent HTTP errors or malformed JSON; bounds attempts', async () => {
  for(const status of [403,404]){let calls=0;await assert.rejects(()=>fetchJson('https://example.test',{fetchImpl:async()=>{calls++;return new Response(null,{status})}}),new RegExp(String(status)));assert.equal(calls,1);}
  let calls=0;await assert.rejects(()=>fetchJson('https://example.test',{fetchImpl:async()=>{calls++;return new Response('bad json')}}),SyntaxError);assert.equal(calls,1);
  calls=0;await assert.rejects(()=>fetchJson('https://example.test',{sleep:async()=>{},fetchImpl:async()=>{calls++;throw new TypeError('network unavailable')}}),/network/);assert.equal(calls,3);
});
