import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {plan,recorded,routeFor,arms} from '../relay/planning.mjs';
import {assess,evaluate,summarize} from '../relay/score.mjs';
import {review,code} from '../inquiry/review.mjs';

const root=new URL('../',import.meta.url);
const data=path=>JSON.parse(readFileSync(new URL(path,root)));
const log=data('data/relay-results.json');
const clarified=data('data/relay-clarified.json');
const cards=data('relay/cases.json'),briefs=data('relay/briefs.json');
const demo=briefs[0];
const lookup=n=>cards[0].latest[n];

test('all strategies replay the frozen receipts and retain the separate walkthrough',()=>{
  const result=execFileSync(process.execPath,[fileURLToPath(new URL('scripts/relay-audit.mjs',root))],{encoding:'utf8'});
  assert.match(result,/Separate clarification replayed: DONE REVIEW_RATES 2/);
  const stats=summarize(cards,log.trials);
  assert.deepEqual(arms.map(a=>stats[a].success),[24,22,23,24,25]);
  assert.deepEqual(arms.map(a=>stats[a].minimal),[2,22,20,21,22]);
  assert.deepEqual(arms.map(a=>stats[a].reads),[90,34,28,27,30]);
  assert.deepEqual(arms.map(a=>stats[a].wrongRelease),[5,5,0,0,0]);
  assert.equal(stats.hybrid.inference,9);
});
test('original ask reads nothing, fresh clarification checks one document and redirects review',async()=>{
  assert.equal(code(review(demo.cache)),'REVIEW_RATES 1');
  const original=await plan({...demo,generate:recorded(log.demo.hybrid),read:()=>assert.fail()});
  assert.equal(original.answer,'ASK');
  assert.equal(assess(demo,original).code,'HOLD');
  const calls=[];
  const refreshed=await plan({note:clarified.note,arm:'model',generate:recorded(clarified.model),read:n=>{calls.push(n);return lookup(n);}});
  assert.deepEqual(calls,['counts']);
  const checked=assess(demo,refreshed);
  assert.equal(checked.code,'REVIEW_RATES 2');
  assert.equal(checked.result.delta,review(demo.cache).delta);
  assert.deepEqual(checked.result.changes,[2,8]);
});
test('receiver ignores the answer key and holds a premature DONE on stale evidence',()=>{
  const proposed={answer:'DONE',receipts:[]};
  const checked=assess({...demo,required:[],latest:demo.cache},proposed);
  assert.equal(checked.code,'HOLD');
  assert.deepEqual(checked.missing,['counts']);
  assert.equal(checked.result.delta,undefined);
  assert.throws(()=>assess({...demo,versions:{counts:1}},proposed),/Invalid source revisions/);
  const missing=assess(demo,{...proposed,receipts:[{name:'counts',value:null}]});
  assert.equal(missing.held,true);
  assert.equal(missing.result.delta,undefined);
});
test('fallback uses the earlier keyword router first and cannot see identifiers or cached fields',async()=>{
  assert.equal(routeFor(briefs[1].note),'keyword');
  let invocations=0;
  const generate=async({messages,tools})=>{
    invocations++;
    assert.equal(messages.length,2);assert.equal(messages[1].content,demo.note);
    assert.doesNotMatch(JSON.stringify(messages),/1920|10000|versions|latest|expected/);
    assert.deepEqual(tools.map(t=>t.function.name),['website_counts','website_periods','website_policy']);
    return {calls:[],content:'ASK',finish:'stop'};
  };
  const simple=await plan({...briefs[1],generate,read:n=>cards[1].latest[n]});
  assert.equal(simple.route,'keyword');assert.equal(invocations,0);
  const uncertain=await plan({...demo,generate,read:()=>assert.fail()});
  assert.equal(uncertain.route,'model');assert.equal(invocations,1);
});
test('replay refuses changed evidence, prohibited arguments, repeated tools and requests after cancellation',async()=>{
  const r=await plan({arm:'model',note:clarified.note,generate:recorded(clarified.model),read:()=>demo.cache.counts});
  assert.equal(r.error,'Recording changed.');assert.equal(assess(demo,r).code,'HOLD');
  let reads=0;
  const read=()=>{reads++;return null;};
  const call=(name,args={})=>({name:'website_'+name,arguments:args});
  for(const calls of [[call('counts',{id:2})],[call('policy'),call('policy')],[call('assign')]]){
    const failed=await plan({...demo,generate:async()=>({finish:'stop',calls}),read});
    assert.equal(failed.error,'Rejected call.');
  }
  await assert.rejects(plan({...demo,generate:recorded(log.demo.hybrid),read,signal:AbortSignal.abort()}),{name:'AbortError'});
  assert.equal(reads,0);
});
test('a technically fresh recommendation can still violate ambiguous instructions',()=>{
  const card=cards.find(c=>c.required===null),trial=log.trials.find(t=>t.id===card.id);
  assert.equal(evaluate(card,trial.metadata).wrongRelease,1);
  assert.equal(evaluate(card,trial.hybrid).wrongRelease,0);
});
