import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {finishPlan} from '../relay/guard.mjs';
import {investigate} from '../relay/investigate.mjs';
import {evaluate} from '../relay/score.mjs';
import {cases} from '../scripts/guard-cases.mjs';
import {independent} from '../reviewer/records/independent.mjs';
const read=f=>JSON.parse(readFileSync(new URL('../'+f,import.meta.url)));
const cards=read('relay/cases.json'),{trials}=read('data/relay-results.json');
const empty={answer:'DONE',reads:0,rounds:[],receipts:[]};
test('A completion never overrules a refusal or expands the approved field set',async()=>{
  const c=cards[13],calls=[];
  const get=name=>{calls.push(name);return c.latest[name]};
  for(const f of [{answer:'ASK'},{error:'failed'},{answer:'INVALID'}]){
    const {checked}=await finishPlan(c,{...empty,...f},{read:get});assert(checked.held);
  }
  assert.deepEqual(calls,[]);
  const {guard,checked}=await finishPlan(c,empty,{read:get,allow:['counts']});
  assert(checked.held);assert.deepEqual(guard.remaining,['policy']);
  assert.deepEqual(calls,['counts']);
  await assert.rejects(finishPlan(c,empty,{read:get,allow:['policy','policy']}));
  await assert.rejects(finishPlan(c,empty,{read:get,allow:['review']}));
  const signal=AbortSignal.abort();
  await assert.rejects(finishPlan(c,empty,{read:get,signal}));
  assert.deepEqual(calls,['counts']);
  await assert.rejects(investigate({card:c,approval:{id:c.id,series:'support-shift-8',clarified:true,fields:['policy']},clarified:true,fields:['counts']}));
});
test('Check only unseen records on DONE and retain initial holds',async()=>{
  let successes=0,wrong=0;
  for(const {id,hybrid} of trials){
    const card=cards[id-1],before=JSON.stringify(hybrid);
    const {run,checked,guard}=await finishPlan(card,hybrid,{read:k=>card.latest[k]});
    assert.equal(JSON.stringify(hybrid),before);
    assert.equal(new Set(run.receipts.map(r=>r.name)).size,run.reads);
    if(hybrid.answer==='ASK')assert.deepEqual(guard.added,[]);
    if(id===14){
      assert.deepEqual(guard.added,['counts','policy']);assert.equal(guard.initial,'HOLD');
      assert.deepEqual(checked.result.targets,[2]);
    }
    if(id===10)assert(checked.held);
    const score=evaluate(card,run);successes+=score.success;wrong+=score.wrongRelease;
  }
  assert.deepEqual([successes,wrong],[29,0]);
});
test('Validate all 36 new snapshots against a separate calculation and compare all failures',async()=>{
  const {rows,totals}=read('data/guard-trials.json');
  assert.equal(rows.length,36);
  const fails=[];
  for(const card of cases){
    const {run,checked}=await finishPlan(card,rows[card.id-1].hybrid,{read:k=>card.latest[k]});
    if(!evaluate(card,run).success)fails.push(card.id);
    if(checked.held)continue;
    const other=independent({...card.cache,...card.latest});
    for(const key of ['action','targets','delta','changes'])assert.deepEqual(other[key],checked.result[key]);
  }
  assert.deepEqual(fails,totals.hybridUnion.failures);
});
