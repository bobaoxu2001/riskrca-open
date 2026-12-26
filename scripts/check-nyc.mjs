// Offline by default. --live compares refreshed public aggregates without writing to disk.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {publicRows} from '../public-data.mjs';
const data=JSON.parse(await readFile(new URL('../sources/nyc-311.json',import.meta.url),'utf8'));
assert.equal(data.endpoint,'https://data.cityofnewyork.us/resource/erm2-nwe9.json');
assert.equal(data.weeks.length,2);
let total=0,missing=0;
for(const [i,w] of data.weeks.entries()){
  const windowName=i===0?'baseline':'current';
  assert.equal(w.start,i===0?'2025-01-13':'2025-01-20');
  assert.equal(w.endExclusive,i===0?'2025-01-20':'2025-01-27');
  for(const [query,expected] of [[w.query,w.results],[w.checkQuery,w.checkResults]]){
    assert.equal(query.$where,`created_date >= '${w.start}T00:00:00' AND created_date < '${w.endExclusive}T00:00:00' AND complaint_type='HEAT/HOT WATER' AND borough IN ('BRONX','BROOKLYN') AND agency='HPD'`);
    assert.equal(query.$group,'borough');
    assert.equal(expected.length,2);
    if(process.argv.includes('--live')){
      const response=await fetch(data.endpoint+'?'+new URLSearchParams(query),{redirect:'error',signal:AbortSignal.timeout(30000)});
      assert.ok(response.ok,'NYC Open Data returned HTTP '+response.status);
      assert.deepEqual(await response.json(),expected,'Snapshot differs. Review source revisions before updating either site.');
    }
  }
  for(const [index,group] of publicRows.entries()){
    const primary=w.results[index], check=w.checkResults[index];
    assert.equal(primary.borough,group.name.toUpperCase());
    assert.equal(primary.borough,check.borough);
    assert.equal(primary.invalid,'0');
    const n=Number(primary.requests), blank=n-Number(primary.closed);
    assert.equal(n,Number(check.unique_requests));
    assert.equal(n-Number(check.same_day),Number(primary.later)+blank);
    assert.deepEqual(group[windowName],{n,rejected:n-Number(check.same_day)});
    total+=n;missing+=blank;
  }
}
assert.equal(total,20839);
assert.equal(missing,1);
console.log('PASS · 20,839 requests · two counting methods · one missing closure stamp · '+(process.argv.includes('--live')?'live source matches snapshot':'frozen source'));
