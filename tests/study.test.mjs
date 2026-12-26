import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze,plan,score,tasks} from '../study/tasks.mjs';
test('pilot answer key is consistent with independent count and rate calculations',()=>{
  for(const t of tasks){
    const d=analyze(t);
    const solution=t.type===0?(Math.abs(d.mix)>Math.abs(d.within)?0:1):
      t.type===1?d.segmentReview.items.findIndex(r=>r.flagged&&r.delta>0):d.bounds[0]<0&&d.bounds[1]>0?0:1;
    assert.equal(t.correct,solution);
  }
});
test('every counterbalanced assignment shows six unique problems, one of each type per condition',()=>{
  for(let seed=0;seed<16;seed++){
    const seq=plan(seed);
    assert.equal(new Set(seq.map(s=>s.task.key)).size,6);
    for(const mode of [false,true])assert.deepEqual(seq.filter(t=>t.assisted===mode).map(t=>t.task.type).sort(),[0,1,2]);
    const mock={schema:'riskrca.pilot.v1',seed,answers:seq.map(t=>({ms:100,choice:t.task.correct}))};
    assert.deepEqual(score(mock).summary.map(s=>[s.correct,s.elapsedMs]),[[3,300],[3,300]]);
    mock.answers.pop();
    assert.throws(()=>score(mock));
  }
});
