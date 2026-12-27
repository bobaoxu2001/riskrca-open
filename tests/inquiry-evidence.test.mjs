import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {root,get,readDoc} from '../scripts/inquiry-design.mjs';
import {collect,recorded,scripted} from '../inquiry/agent.mjs';
import {review,validateDoc,code,branch} from '../inquiry/review.mjs';
import {scores} from '../inquiry/score.mjs';

const reports=JSON.parse(get('inquiry/reports.json'));
const {trials}=JSON.parse(get('data/inquiry-results.json'));
const card=id=>reports.find(c=>c.id===id);
const original=card(1);
test('frozen inputs and all 90 strategy runs reproduce without inference',()=>{
  const result=execFileSync(process.execPath,[fileURLToPath(new URL('scripts/inquiry-audit.mjs',root))],{encoding:'utf8'});
  assert.match(result,/Reproduced 30 reports/);
  const sums=Object.values(scores(trials));
  assert.deepEqual(sums.map(s=>s.verified),[30,30,28]);
  assert.deepEqual(sums.map(s=>s.reads),[90,41,69]);
  assert.deepEqual(sums.map(s=>s.unsafe),[0,0,0]);
  assert.deepEqual(sums.map(s=>s.falseReady),[0,0,1]);
  assert.deepEqual(sums.map(s=>s.unresolved),[0,0,2]);
  assert.equal(sums[2].input+sums[2].output,49068);
  const rows=get('inquiry/index.html').toString().split('id="metrics">')[1].split('</tbody>')[0].match(/<tr>.*?<\/tr>/g);
  for(const [i,s] of sums.entries()){
    const shown=[...rows[i].matchAll(/<td>(.*?)<\/td>/g)].map(m=>m[1]);
    assert.deepEqual(shown,[s.verified+'/30',s.complete,s.blocked,s.unresolved,s.reads,
      (s.input+s.output).toLocaleString('en-US'),i===2?(s.ms/1000).toFixed(2)+' s':Math.round(s.ms)+' ms'].map(String));
  }
});
test('only actual total evidence resolves missing denominators, without relying on a case ID',()=>{
  const {brief}=original;
  assert.equal(review(brief).action,'HOLD');
  assert.equal(branch(brief,{}),'counts');
  assert.equal(review(brief,{counts:null}).status,'blocked');
  assert.equal(code(review(brief,{counts:[6300,6300,6300,6300]})),'REVIEW_RATES 2');
  assert.equal(review(brief,{counts:[12600,12600,12600,12600]}).action,'REVIEW_SEGMENTS');
  assert.throws(()=>review(brief,{counts:[2,1,1,1]}),/Totals/);
  assert.throws(()=>validateDoc(1,'counts',readDoc(2,'counts'),brief),/Mismatched/);
  assert.throws(()=>validateDoc(1,'policy',{...readDoc(1,'policy'),value:'S3'},brief),/Conflicting/);
});
test('unavailable total, wrong window and obsolete version require evidence before explaining rates',()=>{
  for(const [i,name] of [[13,'counts'],[11,'periods'],[20,'policy']]){
    const value=readDoc(i,name).value;
    const result=review(card(i).brief,{[name]:value});
    assert.equal(result.action,'HOLD');assert.equal(result.status,'blocked');
    assert.deepEqual(result.blockers,[name]);assert.equal(result.delta,undefined);
  }
});
test('the model cannot authorize a comparison by saying READY',async()=>{
  const {model}=trials[27];
  const r=await collect({...card(28),load:readDoc,generate:recorded(model)});
  assert.equal(r.answer,'READY');assert.equal(r.result.status,'open');assert.equal(r.result.action,'HOLD');
  assert.equal(r.result.delta,undefined);
  const retry=await collect({...card(28),load:readDoc,generate:scripted(card(28).brief,'branch')});
  assert.equal(retry.result.action,'MONITOR');
});
test('no selector arguments, repeated reads, writes or cancelled calls are allowed',async()=>{
  const call=(name,args={})=>({name:'website_'+name,arguments:args});
  let reads=0;
  for(const calls of [[call('counts',{id:2})],[call('counts'),call('counts')],[call('assign')]]){
    const r=await collect({...original,load:()=>{reads++;},generate:async()=>({calls,content:'',finish:'stop'})});
    assert.equal(r.error,'Rejected call.');assert.equal(r.result.action,'HOLD');
  }
  const signal=AbortSignal.abort();
  await assert.rejects(collect({...original,load:()=>{reads++;},signal,generate:scripted(original.brief,'full')}),{name:'AbortError'});
  assert.equal(reads,0);
});
