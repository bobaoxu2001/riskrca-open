import test from 'node:test';
import assert from 'node:assert/strict';
import {scenarios,origin,trio,verifyReceipts} from '../compare/check.mjs';
import {preview} from '../compare/example.mjs';
import {makeReport} from '../publisher/site-actions.js';
import {fromServiceExport} from '../integration/map.mjs';
import {auditReport} from '../exchange/audit.mjs';
import {readFileSync} from 'node:fs';
test('all 9999 samples compare identical counts, not scenario labels or fixed card order',()=>{
  assert.deepEqual(scenarios.map(mode=>makeReport(17,mode)),preview);
  const winners=new Set(),queues=new Set();
  for(let sample=1;sample<=9999;sample++){
    const order=scenarios.map((_,i)=>scenarios[(sample+i)%3]);
    const input=order.map(mode=>makeReport(sample,mode)),result=trio(input);
    winners.add(result.winner);queues.add(result.rows[result.winner].packet.claim.targets[0]);
    assert.equal(order[result.winner],'checked');
    for(const [i,r] of result.rows.entries()){
      assert.equal(r.type,{checked:'accept',proposal:'return',policy:'policy'}[order[i]]);
      assert.deepEqual(r.check.correction.claim.targets,result.rows[result.winner].packet.claim.targets);
    }
  }
  assert.equal(winners.size,3);assert.equal(queues.size,2);
});
test('mismatched evidence, repeated receipts and mixed sources never produce a result',()=>{
 const batch=scenarios.map((mode,i)=>({sample:17,mode,requestId:String(i),origin,network:'dispatch',tool:'website_fetch_report',packet:preview[i]}));
 const read=b=>verifyReceipts(b,17,scenarios);
 assert.equal(read(batch).winner,0);
 for(const change of [{requestId:'0'},{origin:'https://example.org'},{sample:18},{network:'other'},{tool:'other'},{mode:'checked'},{packet:makeReport(18,'proposal')},{packet:preview[0]}]){
   assert.throws(()=>read([batch[0],{...batch[1],...change},batch[2]]));
 }
 assert.throws(()=>read(batch.slice(0,2)));
});
test('an alternate export format preserves a wrong recommendation and verifies the correction',()=>{
 const csv=readFileSync(new URL('../integration/desk.csv',import.meta.url),'utf8');
 const packet=fromServiceExport(csv);
 const wrong=auditReport(packet);
 assert.equal(wrong.ok,false);assert.equal(wrong.fieldOK,true);
 assert.deepEqual(wrong.correction.claim.targets,[2]);
 assert.deepEqual(packet.claim.targets,[1]);
 assert.equal(auditReport(wrong.correction).ok,true);
 assert.equal(auditReport(fromServiceExport(csv,{assigned:2})).ok,true);
 assert.equal(auditReport(fromServiceExport(csv,{assigned:2,threshold:3})).policyOK,false);
 for(const value of [csv.replace('6400','6401'),csv.replace('lane','extra'),csv.replace('768',''),csv.replace('960','960.5'),csv.replace('960','99999'),csv.replace('recent','prior'),csv.replace('768','-2'),csv+'\n3,prior,40,4']){
   assert.throws(()=>fromServiceExport(value));
 }
});
