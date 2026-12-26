import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {referenceFor} from '../chat-evidence.mjs';
import {investigate} from '../evidence.mjs';

test('the displayed model error is a recorded quote and four case-matched reads',async()=>{
  const load=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
  const log=JSON.parse(await load('docs/model-tool-first.json'));
  assert.equal(log.model.toolFirst,true);
  const trial=log.trials[0];
  const app=await load('app.mjs');
  const quote=app.match(/<small>Model answer · excerpt<\/small>“([^”]+)”/)[1];
  assert.ok(trial.answer.includes(quote));
  assert.equal(trial.receipts.length,4);
  assert.equal(new Set(trial.receipts.map(r=>r.agent)).size,4);
  for(const r of trial.receipts){
    assert.deepEqual([r.ok,r.id,r.threshold,r.production_action_authorized],[true,'mix',2,false]);
  }
  const d=investigate('mix',{threshold:2});
  const a=trial.receipts.find(r=>r.agent==='attribution');
  assert.deepEqual([a.mix,a.within],[d.mix,d.within]);
  assert.deepEqual([d.baseline.rate,d.current.rate,d.delta],[9,16,7]);
});
test('chat references follow the executed case, coverage and alert threshold',()=>{
  assert.match(referenceFor('mix at 2 pp'),/9% → 16%. \+7 pp. Mix \+8 pp, within -1 pp/);
  assert.match(referenceFor('offset at 2 pp'),/flagged groups/);
  assert.match(referenceFor('partial at 1 pp'),/Withhold attribution/);
  assert.match(referenceFor('public at 3.5 pp'),/86.11% → 89.63%/);
  assert.notEqual(referenceFor('drift at 5 pp'),referenceFor('drift at 2 pp'));
  for(const key of ['custom at 1 pp','mix at 11 pp','mix at . pp','<script>'])assert.equal(referenceFor(key),'');
});
