// Check consistency of the published browser log. This cannot attest to authorship.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {assess} from '../relay/score.mjs';
import {review} from '../inquiry/review.mjs';
const load=async name=>JSON.parse(await readFile(new URL('../'+name,import.meta.url)));
const {live,model,runs}=await load('docs/shift-browser-live.json');
const cases=await load('relay/cases.json');
assert.equal(live,true);
assert.equal(model.weightsSHA256,(await load('relay/freeze.json')).spec.weights);
const seen=new Set();
assert.deepEqual(runs.map(({result:r})=>[r.id,r.mode,r.answer,r.decision.action,r.receipts.map(a=>a.field)]),[
 [1,'live inference','ASK','HOLD',[]],
 [1,'live inference','DONE','REVIEW_RATES',['counts','review']],
 [20,'live inference','DONE','REVIEW_RATES',['counts','policy','review']],
 [10,'keyword','DONE','HOLD',['counts']]
]);
for(const {result:r,turns} of runs){
 const card=cases.find(c=>c.id===r.id);
 assert.equal(r.series,'support-shift-8');
 assert.equal(r.production_action_authorized,false);
 assert.equal(r.note,r.scope==='totals and check'?'Please refresh the ticket totals only.':card.note);
 const observations=[];
 for(const a of r.receipts){
   const remote=['counts','periods'].includes(a.field);
   assert.equal(a.origin,remote?'https://riskrca-publisher.vercel.app':'https://riskrca-review.vercel.app');
   assert.equal(a.network,remote?'totals':'policy');
   assert.equal(a.tool,'website_read_revision');
   assert.equal(a.id,r.id);
   assert.equal(a.series,r.series);
   assert.ok(a.requestId&&!seen.has(a.requestId));
   seen.add(a.requestId);
   if(a.field==='review'){
     assert.deepEqual(a.version,card.versions);
     const {status,targets,changes,delta,action}=review({...card.cache,...card.latest});
     assert.deepEqual(a.value,{status,targets,changes,delta,action});
     assert.deepEqual(targets,[2]);
   }else{
     assert.equal(a.version,card.versions[a.field]);
     assert.deepEqual(a.value,card.latest[a.field]);
     observations.push({name:a.field,value:a.value});
   }
 }
 assert.deepEqual(r.observations,observations);
 if(r.mode==='live inference'){
   assert.deepEqual(turns.flatMap(t=>t.calls),observations.map(a=>({name:'website_'+a.name,arguments:{}})));
   assert.equal(turns.at(-1).stop,r.answer);
 }else assert.equal(turns.length,0);
 const checked=assess(card,{receipts:observations,answer:r.answer});
 assert.deepEqual(r.decision,checked.result);
 assert.equal(r.held,checked.held);
 assert.equal(r.reason,checked.reason);
 assert.equal(!r.held,r.receipts.at(-1)?.field==='review');
}
console.log('Recomputed all four browser runs and checked '+seen.size+' cross-site receipts.');
