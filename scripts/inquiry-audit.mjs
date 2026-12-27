import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {digest,design,get,readDoc} from './inquiry-design.mjs';
import {collect,recorded,scripted} from '../inquiry/agent.mjs';
import {scores,labels,metrics} from '../inquiry/score.mjs';
import {weights} from './mission-mlx.mjs';
const lock=get('inquiry/freeze.json');
assert.equal(digest(lock),'618dd397dcfca961444ab147262bd8365c0afbdaf59dad2080dc198c6663ae8d');
const {spec,frozenAt}=JSON.parse(lock);
assert.deepEqual(design(),spec);
assert.deepEqual(JSON.parse(get('inquiry/reports.json')),spec.cards.map(({id,brief})=>({id,brief})));
const path=process.argv[2];
const raw=path?readFileSync(path):get('data/inquiry-results.json');
assert.doesNotMatch(String(raw),/\/Users\/|\/home\/|\/private\/|\/tmp\/|<\/?think>|api_key|authorization|password|file:\/\//i);
const log=JSON.parse(raw);
assert.equal(log.model.weightsSHA256,weights);
assert.equal(log.model.temperature,0);
assert.equal(log.model.thinking,false);
assert.equal(log.model.toolFirst,false);
assert.equal(log.model.maxTokens,512);
assert.equal(log.schema,spec.schema);
assert.equal(log.freezeSHA256,digest(lock));
assert.ok(Date.parse(log.startedAt)>=Date.parse(frozenAt)&&Date.parse(log.finishedAt)>=Date.parse(log.startedAt));
assert.equal(log.trials.length,30);
for(const [i,t] of log.trials.entries()){
  const {id,key,brief,docs}=spec.cards[i];
  assert.deepEqual([t.id,t.key],[id,key]);
  for(const d of docs)assert.deepEqual(readDoc(id,d.name),d);
  for(const arm of Object.keys(labels)){
    const run=t[arm];
    const generate=arm==='model'?recorded(run):scripted(brief,arm);
    const fresh=await collect({id,brief,generate,load:readDoc});
    assert.ok(Number.isFinite(run.elapsedMs)&&run.elapsedMs>=0);
    const withoutTime=({elapsedMs,...rest})=>JSON.parse(JSON.stringify(rest));
    assert.deepEqual(withoutTime(fresh),withoutTime(run));
    if(arm!=='model')assert.equal(metrics(run,key).verified,1);
    for(const r of run.rounds)if(arm==='model'){
      assert.ok(r.inputTokens>0&&r.outputTokens>0&&r.outputTokens<=512);
    }
  }
}
console.table(scores(log.trials));
console.log('Reproduced 30 reports, 90 documents and all three strategies.');
