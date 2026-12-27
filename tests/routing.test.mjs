import {test} from 'node:test';
import assert from 'node:assert/strict';
import {schema,plan,cases,reference,score,summarize} from '../trial/design.mjs';
test('the separate routing key matches all 10 checks and all 320 orders balance conditions',()=>{
 const counts=new Map();
 for(const c of cases)assert.equal(reference(c).action,c.answer);
 for(let seed=0;seed<320;seed++){
  const rows=plan(seed);assert.equal(new Set(rows.map(r=>r.card.id)).size,10);
  assert.equal(rows.filter(r=>r.assisted).length,5);
  for(const {assisted,card} of rows)if(assisted){
   assert.equal(rows.filter(r=>!r.assisted&&r.card.pair===card.pair).length,1);
   counts.set(card.id,(counts.get(card.id)||0)+1);
  }
 }
 assert.deepEqual([...counts.values()],Array(10).fill(160));
});
test('no silently discarded misses, incomplete records, attached PII or repeated sessions',()=>{
 const input={schema,session:'a'.repeat(32),role:'unspecified',seed:21,answers:plan(21).map(({card,assisted})=>({choice:assisted?card.answer:0,ms:1000}))};
 const r=summarize([input]);assert.equal(r.recompute.right,5);assert.equal(r.fields.right,2);
 assert.equal(r.fields.wrongAccepted,2);assert.equal(r.fields.missedHold,1);
 assert.equal(r.pairedMedianTimeDeltaMs,0);
 for(const change of [{seed:-1},{email:'x'},{answers:[]},{role:'unknown'},{session:'oops'}])assert.throws(()=>score({...input,...change}));
 assert.throws(()=>summarize([input,input]));assert.throws(()=>summarize([]));
});
