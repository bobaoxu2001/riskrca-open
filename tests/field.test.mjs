import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cards} from '../field/cards.mjs';
import {allocation,schedule,revision,rateChange,readBoth,sourceURL} from '../field/protocol.mjs';
import {review} from '../inquiry/review.mjs';
import {independent} from '../reviewer/records/independent.mjs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const doc=(source,id)=>JSON.parse(read(source+'/field/'+id+'.json'));
const local=['cards.mjs','run.mjs','protocol.mjs','index.html'].map(p=>read('field/'+p)).join('');
test('six real records, indistinguishable caches in each pair, different decisions, no assigned receipt codes in the sheet',()=>{
  const codes=new Set(),pairs=new Map();
  const choices={};
  for(const [s,c] of Object.entries(cards)){
    const id=+s;
    const t=revision(doc('publisher',id),id,'totals'),r=revision(doc('reviewer',id),id,'rules');
    for(const code of [t.code,r.code]){
      assert(!local.includes(code));assert(!codes.has(code));codes.add(code);
    }
    const key=JSON.stringify(c);
    if(!pairs.has(key))pairs.set(key,new Set());
    const v={late:c.late,counts:[c.counts[0],t.q1,c.counts[2],t.q2],periods:[28,r.days],policy:r.policy};
    const m=review(v),second=independent(v);
    assert.notEqual(t.q1,c.counts[3]);assert.notEqual(t.q2,c.counts[1]);
    const values=rateChange(c,t.q1,t.q2);
    if(m.action==='HOLD')assert.equal(second.status,'hold');
    else{
      assert.deepEqual(second.targets,m.targets);assert.equal(m.targets.length,1);
      assert.deepEqual(values.flatMap((x,i)=>x>=4?[i+1]:[]),m.targets);
    }
    choices[id]=m.action==='HOLD'?'HOLD':'Q'+m.targets[0];
    pairs.get(key).add(choices[id]);
  }
  assert.equal(codes.size,12);assert.equal(pairs.size,3);
  assert([...pairs.values()].every(x=>x.size===2));
  for(const order of 'ABCD'){
    const blocks=allocation(order);
    assert.notEqual(blocks[0].arm,blocks[1].arm);
    const deck=schedule(order);
    assert.equal(new Set(deck.map(t=>t.id)).size,6);
    for(const arm of ['manual','assisted']){
      const assigned=deck.filter(x=>x.arm===arm).map(x=>x.id);
      assert.equal(assigned.map(id=>choices[id]).sort().join(),'HOLD,Q1,Q2');
      assert.equal(new Set(assigned.map(id=>JSON.stringify(cards[id]))).size,3);
    }
  }
});
test('wrong headers, shifts, codes and quantities fail the assisted import',async()=>{
  const t=doc('publisher',723);
  for(const bad of [{revision:1},{record:'rules'},{id:284},{series:'other'},{code:'ABC'},{q1:1},{q2:-3},{q1:null}])
    assert.throws(()=>revision({...t,...bad},723,'totals'));
  assert.throws(()=>sourceURL(100,'totals'));assert.throws(()=>sourceURL(723,'other'));
  await assert.rejects(readBoth(723,{consent:false}),/Approval/);
  const controller=new AbortController();controller.abort();
  await assert.rejects(readBoth(723,{consent:true,signal:controller.signal}),/aborted/i);
});
