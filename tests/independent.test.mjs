import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {independent} from '../reviewer/records/site-actions.js';
import {review} from '../inquiry/review.mjs';
import {confirmed} from '../relay/flow.mjs';
const facts=(counts,late)=>({periods:[28,28],policy:'S4',counts,late});
const read=n=>readFileSync(new URL('../reviewer/records/'+n,import.meta.url),'utf8');
const oracle=f=>{
  const {status,action,targets,changes,delta}=review(f);
  return action==='HOLD'?{status:'hold'}:{status,action,targets,changes,delta};
};
test('the relay receiver has no dependencies on the source verifier or report labels',()=>{
  assert.doesNotMatch(read('independent.mjs'),/\bimport\b|\brebuild\b|\bverifyClaim\b/);
  assert.doesNotMatch(read('site-actions.js'),/claim\.mjs|validator\.mjs|\brebuild\b/);
  for(let i=1;i<=31;i++){
    const v=JSON.parse(read('files/'+i+'-review.json')).value;
    const expected=oracle(v);
    assert.deepEqual(independent(v),expected);
    assert.deepEqual(independent({...v,id:42,targets:[2,1],action:'CHECK_MIX',delta:-44}),expected);
  }
});
test('midpoint and significance decisions match explicit hand calculations, not just the other implementation',()=>{
  const check=(counts,late,delta,changes,action,targets)=>{
    const v=facts(counts,late);
    assert.deepEqual(independent(v),{status:'complete',targets,delta,changes,action});
  };
  check([10000,12000,10000,8000],[1400,1920,700,1200],5.1,[2,8],'REVIEW_RATES',[2]);
  check([10000,10000,10000,10000],[1000,1400,1500,1899],3.995,[4,3.99],'REVIEW_SEGMENTS',[1]);
  check([500,500,500,500],[75,95,85,105],4,[4,4],'REVIEW_RATES',[]);
  check([3700,3700,3700,3700],[370,666,814,518],0,[8,-8],'REVIEW_SEGMENTS',[1,2]);
  check([14800,7400,3700,11100],[1480,666,1110,3219],7,[-1,-1],'CHECK_MIX',[]);
  check([14800,7400,3700,11100],[1480,1036,740,2664],8,[4,4],'REVIEW_BOTH',[1,2]);
  check([5000,5000,5000,5000],[500,700,500,700],4,[4,4],'REVIEW_RATES',[1,2]);
  check([5000,5000,5000,5000],[700,500,900,500],-6,[-4,-8],'REVIEW_RATES',[2,1]);
  check([5000,5000,5000,5000],[500,500,500,500],0,[0,0],'MONITOR',[]);
});
test('bad records, ambiguous windows, small margins and too-small queues stop the review',()=>{
  const v=facts([5000,5000,5000,5000],[700,500,900,500]);
  for(const bad of [null,{},[],{...v,policy:'S3'},{...v,periods:[28,27]},{...v,periods:[28]},
    {...v,counts:[null,5000,5000,5000]},{...v,late:[700,500,900,500.5]},
    {...v,counts:[5000,5001,0,5000]},{...v,late:[700,500,900,5001]},
    {...v,late:[4,500,5,500]},{...v,late:[4996,500,4995,500]},facts([29,500,500,500],[10,50,50,50])]){
    assert.deepEqual(independent(bad),{status:'hold'});
  }
});
test('a plausible change in counts can leave the aggregate intact while invalidating the proposed target',()=>{
  const current=facts([10000,12000,10000,8000],[1400,1920,700,1200]);
  const old={...current,counts:[10000,8000,10000,12000]};
  const actual=independent(current),stale=review(old);
  assert.equal(stale.delta,actual.delta);assert.deepEqual(stale.targets,[1]);
  assert.deepEqual(actual.targets,[2]);assert(!confirmed(stale,actual));
  const local=review(current);
  assert(confirmed(local,actual));
  for(const mismatch of [{targets:[1]},{changes:[8,2]},{action:'REVIEW_BOTH'},{delta:5.10001},{status:'hold'}])
    assert(!confirmed(local,{...actual,...mismatch}));
});
test('precision parity across 5,000 deterministic shifts, sparse margins, rounded cutoffs and reverse directions',()=>{
  let state=123456789;
  const random=n=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state%n};
  for(let i=0;i<5000;i++){
    const counts=Array.from({length:4},()=>i%3===0?1+random(130):1+random(1000000));
    const late=counts.map(n=>i%4===0?Math.min(n,random(18)):i%5===0?n-Math.min(n,random(18)):random(n+1));
    const v=facts(counts,late);
    assert.deepEqual(independent(v),oracle(v),'Generated sample '+i);
  }
});
