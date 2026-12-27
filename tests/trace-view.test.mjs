import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {compareRuns} from '../trace-view.mjs';

const log=name=>JSON.parse(readFileSync(new URL('../data/model-'+name+'.json',import.meta.url)));
test('paired viewer scores real calls separately from answer text',()=>{
  const base=log('sequence'), follow=log('collaboration');
  const rows=compareRuns(base,follow);
  assert.deepEqual(rows.map(r=>r.id),['mix','partial','drift','offset','public']);
  assert.ok(rows.every(r=>!r.left.ordered));
  assert.match(rows[0].reference,/Total \+7 pp · Mix \+8 pp · Within −1 pp/);
  assert.match(rows[1].reference,/Attribution withheld/);
  assert.match(rows[4].action,/Brooklyn/);
  assert.equal(rows[4].groups,'Groups for review · Brooklyn +4.34 pp');
  assert.match(rows[3].note,/unsupported/);
  assert.ok(rows[0].right.ordered);
  const copy=structuredClone(follow);
  copy.trials[0].answer='This is deliberately wrong.';
  assert.equal(compareRuns(base,copy)[0].right.ordered,true);
  copy.trials[0].receipts.pop();
  assert.equal(compareRuns(base,copy)[0].right.ordered,false);
});
test('changes to the prompt, evidence source, threshold or weights prevent a paired comparison',()=>{
  for(const change of [
    log=>log.trials[0].prompt+=' more',
    log=>log.trials[2].threshold=3,
    log=>log.trials.pop(),
    log=>log.sha256['public-data.mjs']='other',
    log=>log.model.weightsSHA256='other',
  ]){
    const follow=log('collaboration');
    change(follow);
    assert.throws(()=>compareRuns(log('sequence'),follow),/Mismatched/);
  }
});
