import test from 'node:test';
import assert from 'node:assert/strict';
import {plan} from '../study/tasks.mjs';
import {summarize} from '../study/summary.mjs';
const mock=(seed,k)=>({schema:'riskrca.pilot.v1',seed,answers:plan(seed).map(({task,assisted})=>({choice:assisted?task.correct:(task.correct+1)%4,ms:k*(assisted?20:30)}))});
test('paired groups, elapsed time and duplicate protection',()=>{
 const a=mock(1,1),b=mock(9,2);
 const result=summarize([a,b]);
 assert.deepEqual(result.views.map(x=>[x.correct,x.total,x.medianThreeCasesMs]),[[0,6,135],[6,6,90]]);
 assert.deepEqual(result.views[0].errors,{C:2,G:2,U:2});
 assert.equal(result.assistedFirst,1);
 assert.equal(result.paired.moreCorrect,2);
 assert.equal(result.paired.medianDifferenceMs,-45);
 assert.throws(()=>summarize([a,structuredClone(a)]),/Duplicate/);
 assert.throws(()=>summarize([{...a,user:'extra'}]),/unedited/);
 assert.equal(summarize([]).views[0].medianThreeCasesMs,null);
});
