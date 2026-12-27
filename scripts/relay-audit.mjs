// Re-run the reference actions and receiver against recorded calls, offline.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {arms,plan,recorded,routeFor} from '../relay/planning.mjs';
import {assess,summarize} from '../relay/score.mjs';
import {names} from '../inquiry/review.mjs';
import {buildCases} from './relay-cases.mjs';
import {weights} from './mission-mlx.mjs';
globalThis.fetch=()=>{throw new Error('No network access.');};
const root=new URL('../',import.meta.url),get=f=>readFileSync(new URL(f,root));
const digest=raw=>createHash('sha256').update(raw).digest('hex');
const lock=get('relay/freeze.json');
assert.equal(digest(lock),'5ddb8ab79cdf834cd6e0471f645d22163307ee7abd0e57dc2931409a99d408c7');
const {spec,frozenAt}=JSON.parse(lock);
for(const [file,hash] of Object.entries(spec.files))assert.equal(digest(get(file)),hash,file);
const cases=JSON.parse(get('relay/cases.json'));
assert.deepEqual(cases,buildCases());
const briefs=JSON.parse(get('relay/briefs.json'));
assert.deepEqual(briefs,cases.map(({id,note,cache,versions})=>({id,note,cache,versions})));
const records=Object.fromEntries(names.map(name=>[name,JSON.parse(get('relay/records/'+name+'.json'))]));
const raw=process.argv[2]?readFileSync(process.argv[2]):get('data/relay-results.json');
assert.doesNotMatch(String(raw),/\/Users\/|\/home\/|\/private\/|\/tmp\/|<\/?think>|api_key|authorization|password|file:\/\//i);
const log=JSON.parse(raw);
assert.equal(log.freezeSHA256,digest(lock));
assert.equal(log.schema,spec.schema);
assert.equal(log.model.weightsSHA256,weights);
assert.equal(log.model.temperature,0);
assert.equal(log.model.toolFirst,false);
assert.equal(log.model.thinking,false);
assert.equal(log.model.maxTokens,512);
assert.ok(Date.parse(log.startedAt)>=Date.parse(frozenAt)&&Date.parse(log.finishedAt)>=Date.parse(log.startedAt));
assert.deepEqual([log.demo.id,...log.trials.map(t=>t.id)],cases.map(c=>c.id));
const clearTime=({elapsedMs,...rest})=>JSON.parse(JSON.stringify(rest));
for(const [i,t] of [log.demo,...log.trials].entries()){
  const c=cases[i];
  for(const n of names){
    assert.deepEqual(records[n][c.id],c.latest[n]);
    assert.equal(c.versions[n],JSON.stringify(c.cache[n])===JSON.stringify(c.latest[n])?1:2);
  }
  for(const arm of arms){
    const run=t[arm];
    assert.equal(run.route,routeFor(c.note,arm));
    assert.ok(Number.isFinite(run.elapsedMs)&&run.elapsedMs>=0);
    const executed=[];
    const fresh=await plan({...briefs[i],arm,read:name=>{
      assert(!executed.includes(name));executed.push(name);return records[name][c.id];
    },generate:recorded(run)});
    assert.deepEqual(clearTime(fresh),clearTime(run));
    assert.equal(executed.length,run.reads);
    for(const r of run.rounds)if(run.route==='model'){
      assert.ok(r.inputTokens>0&&r.outputTokens>0&&r.outputTokens<=512);
    }
    const live=assess(briefs[i],fresh);
    assert.deepEqual(live,assess(c,run));
    if(live.missing.length||run.error||run.answer==='ASK')assert.equal(live.code,'HOLD');
  }
}
const totals=summarize(cases,log.trials);
assert.deepEqual(totals,log.totals);
console.table(totals);
console.log('Replayed all readings for the walkthrough plus 30 paired reports and five strategies.');
const extra=process.argv[3]?readFileSync(process.argv[3]):get('data/relay-clarified.json');
assert.doesNotMatch(String(extra),/\/Users\/|\/home\/|\/private\/|\/tmp\/|<\/?think>|api_key|authorization|password|file:\/\//i);
const {id,note,model}=JSON.parse(extra);
assert.equal(id,1);
assert.equal(note,'Please refresh the ticket totals only.');
assert.equal(model.route,'model');
const clarified=await plan({note,arm:'model',generate:recorded(model),read:name=>records[name][id]});
assert.deepEqual(clearTime(clarified),clearTime(model));
console.log('Separate clarification replayed:',clarified.answer,assess(briefs[0],clarified).code);
