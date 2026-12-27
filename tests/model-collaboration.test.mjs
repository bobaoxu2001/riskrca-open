import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AgentNetwork,ActionRegistry} from '../runtime/index.js';
import {registerActions} from '../site-actions.js';
import {investigate} from '../evidence.mjs';
import {summarize} from '../model-score.mjs';
import {investigationQuestion} from '../model-collaboration.mjs';
import {runModelReview} from '../model-panel.mjs';

const load=f=>JSON.parse(readFileSync(new URL('../'+f,import.meta.url)));
const current=load('data/model-collaboration.json');
const before=load('data/model-sequence.json');
const base='https://test.invalid/analysis';
function fixture(chat) {
  const network=new AgentNetwork(load('riskrca.network.json'),'riskrca');
  const actions=new ActionRegistry();
  registerActions({register:def=>actions.register({base,network:'riskrca'},def)});
  return {actions,byokKey:true,history:['private prior chat'],slyData:{note:'private prior note'},
    top:{base,network,manifest:load('agent-manifest.json'),llm:{chat}}};
}
const call=(name,args,id='choice')=>({id,type:'function',function:{name,arguments:JSON.stringify(args)}});

test('the paired trials keep the prompts and weights, including the first rejected handoff',()=>{
  const cases=log=>log.trials.map(t=>[t.test,t.id,t.threshold,t.prompt]);
  for (const log of [current,load('data/model-one-choice.json'),load('data/model-first-staged.json'),load('data/model-four-choice.json')]) {
    assert.deepEqual(cases(log),cases(before));
    assert.equal(log.model.weightsSHA256,before.model.weightsSHA256);
    assert.equal(log.model.toolFirst,false);
    assert.equal(log.model.collaboration,true);
    for (const trial of log.trials) assert.equal(trial.prompt,investigationQuestion(trial.id,trial.threshold));
  }
  for (const name of ['first-staged','four-choice']) {
    const first=load('data/model-'+name+'.json').trials.find(t=>t.id==='partial');
    const score=summarize(investigate,first);
    assert.equal(score.attributionRequested,true);
    assert.equal(score.ordered,false);
    assert.deepEqual(first.receipts.map(r=>r.agent),['risk_lead','verifier']);
    assert.ok(first.error);
  }
});

// Only the model choices are replayed. All website reads and dispatches run
// from scratch via the same isolated runner as the visitor's optional panel.
for (const trial of current.trials) test('fresh website results for the recorded choices · '+trial.id,async()=>{
  const rounds=[...trial.rounds];
  const seen=[];
  const engine=fixture(async function({tools,messages,parentSpan}) {
    const turn=rounds.shift();
    assert.equal(this.trace.spans.get(parentSpan).agent,turn.agent);
    assert.doesNotMatch(JSON.stringify(messages),/private prior/);
    assert.deepEqual(tools.map(t=>t.function.name),turn.available);
    assert.ok(!turn.available.includes('website_open_case'));
    assert.ok(turn.calls.length<=1);
    if (turn.agent==='risk_lead' && turn.calls.length) {
      assert.deepEqual(turn.available,['website_inspect_case','verifier','attribution','strategist']);
    }
    return {content:turn.calls.length?'':'Test reply.',toolCalls:turn.calls.map(c=>call(c.name,c.arguments,'test-'+rounds.length))};
  });
  const review=await runModelReview(engine,trial,step=>seen.push(step));
  assert.equal(rounds.length,0);
  assert.equal(review.calls,trial.rounds.length);
  assert.equal(review.answer,'Test reply.');
  assert.equal(review.decision.verdict,investigate(trial.id,{threshold:trial.threshold}).verdict);
  assert.deepEqual(seen.map(s=>[s.agent,s.tool,s.result.id,s.result.threshold]),
    trial.receipts.map(s=>[s.agent,s.tool,s.id,s.threshold]));
  assert.equal(summarize(investigate,trial).ordered,true);
  assert.equal(seen.some(s=>s.agent==='attribution'),trial.id!=='partial');
  assert.equal(engine.top.llm.trace,undefined);
  assert.deepEqual(engine.history,['private prior chat']);
});

test('custom, missing configuration and cancelled requests do not call a provider',async()=>{
  let calls=0;
  const engine=fixture(()=>calls++);
  for (const selection of [{id:'custom',threshold:2},{id:'mix',threshold:-1},{id:'mix',threshold:11}]) {
    await assert.rejects(runModelReview(engine,selection));
  }
  const ok={id:'mix',threshold:2};
  await assert.rejects(runModelReview(engine,ok,undefined,AbortSignal.abort()));
  engine.byokKey='';
  await assert.rejects(runModelReview(engine,ok));
  assert.equal(calls,0);
});

test('never fill in, replay or dispatch a wrong, empty or batched choice',async()=>{
  const args={id:'mix',threshold:2};
  const read='website_inspect_case';
  for (const choices of [
    [], [call('website_open_case',args)], [call('attribution',{request:'Do it.'})],
    [call(read,{...args,id:'drift'})], [call(read,{id:'mix'})],
    [call(read,args),call('verifier',{request:'Do it.'},'next')],
  ]) {
    let attempts=0,receipts=0;
    const engine=fixture(async()=>{attempts++;return {content:'Guess',toolCalls:choices};});
    await assert.rejects(runModelReview(engine,args,()=>receipts++));
    assert.equal(attempts,1);
    assert.equal(receipts,0);
  }
});

test('an attribution request after incomplete coverage stops before dispatch',async()=>{
  const trial=load('data/model-first-staged.json').trials.find(t=>t.id==='partial');
  const rounds=[...trial.rounds];
  const seen=[];
  const engine=fixture(async()=>{
    const turn=rounds.shift();
    return {content:turn.calls.length?'':'Incomplete.',toolCalls:turn.calls.map(c=>call(c.name,c.arguments,'test-'+rounds.length))};
  });
  await assert.rejects(runModelReview(engine,trial,step=>seen.push(step)),/did not select/);
  assert.equal(rounds.length,0);
  assert.deepEqual(seen.map(r=>r.agent),['risk_lead','verifier']);
  assert.equal(seen.at(-1).result.complete,false);
});
