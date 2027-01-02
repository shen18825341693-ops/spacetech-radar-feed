import { test } from "node:test";
import assert from "node:assert/strict";
import { retainNewsCoverage, sourceCoverage, hasCachedCoverage, verifiedHeadlines } from "./coverage.mjs";
const make = (sourceId, id, extra = {}) => ({ sourceId, url: "https://example.com/news/"+id,
  publishedDate: "2026-12-29", firstSeenAtUtc: "2027-01-02T00:00:00.000Z", ...extra });
test("source quotas preserve a small source and retain chronological order within the cap", () => {
  const bulk = Array.from({length: 500}, (_, i) => make("large", i));
  const tiny = make("small","undated", { publishedDate: null });
  const result = retainNewsCoverage([...bulk, tiny]);
  assert.equal(result.length, 500);
  assert.deepEqual(result, [...bulk.slice(0,499),tiny]);
});
test("manual backup cannot hide lack of auto coverage", () => {
  const manual = make("small","manual", { collectionMethod: "manual_verified" });
  const auto = make("small","auto", { publishedDate: null });
  assert.equal(sourceCoverage({status:"ok"},[]).status, "error");
  assert.equal(sourceCoverage({status:"ok"},[manual]).status, "error");
  assert.equal(sourceCoverage({status:"error", reason:"HTTP 429"},[manual]).reason,"HTTP 429");
  assert.equal(sourceCoverage({status:"paused"},[manual]).status, "paused");
  assert.equal(sourceCoverage({status:"ok"},[manual,auto]).status, "ok");
  assert.match(sourceCoverage({status:"ok"},[manual,auto]).reason,/freshness cannot be established/);
  assert.equal(hasCachedCoverage("small",[manual]),false);
  assert.equal(hasCachedCoverage("small",[manual,auto]),true);
  assert.equal(hasCachedCoverage("other",[manual,auto]),false);
});
test("retention reserves an automatic record even if manual link is newer", () => {
  const manual = make("small","manual", { collectionMethod:"manual_verified" });
  const auto = make("small","auto", { publishedDate:null });
  const big = make("large","large");
  assert.deepEqual(retainNewsCoverage([manual,big,auto],2),[big,auto]);
});
test("manual records validate official host/date and cannot claim a source succeeded", () => {
  const c = [{id:"small", hosts:["example.com"], articlePattern:"/news/", track:"national",entityIds:["test"]}];
  const row={sourceId:"small",url:"https://example.com/news/verified",title:"A sourced headline",publishedDate:"2026-12-29",verifiedAtUtc:"2027-01-02T00:00:00.000Z"};
  const now="2027-01-02T01:00:00.000Z";
  const entry=verifiedHeadlines([row],c,now)[0];
  assert.equal(entry.collectionMethod,"manual_verified");assert.equal(entry.firstSeenAtUtc,row.verifiedAtUtc);
  assert.throws(()=>verifiedHeadlines([{...row,url:"https://other.com/news/fake"}],c,now));
  assert.throws(()=>verifiedHeadlines([{...row,publishedDate:"2027-01-03"}],c,now));
  assert.throws(()=>verifiedHeadlines([row,row],c,now));
});
