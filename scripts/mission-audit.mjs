// Offline checks. The published benchmark includes wrong decisions by design.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {design,digest,root} from './mission-design.mjs';
import {investigateAssignment} from '../mission/graph.mjs';
import {fieldDecision,guardDecision,totals} from '../mission/score.mjs';
import {checkRun,replay,scenarios,publisher} from '../mission/remote.mjs';
import {weights} from './mission-mlx.mjs';

const load=path=>readFileSync(new URL(path,root));
const lock=load('mission/freeze.json');
assert.equal(digest(lock),'47d1c92af4d153b1eb5d36fa5457e4f986689ddca081c4c0719fbc46e369c249');
const frozen=JSON.parse(lock);
assert.deepEqual(design(),frozen.design);
const read=(path,selected)=>{
  const bytes=selected?readFileSync(selected):load(path);
  assert.doesNotMatch(String(bytes),/\/Users\/|\/home\/|\/private\/|\/tmp\/|<\/?think>|api_key|authorization|password|file:\/\//i);
  const log=JSON.parse(bytes);
  assert.equal(log.model.weightsSHA256,weights);
  assert.equal(log.model.temperature,0);
  assert.equal(log.model.toolFirst,false);
  assert.equal(log.model.thinking,false);
  assert.ok(Date.parse(log.finishedAt)>=Date.parse(log.startedAt));
  return log;
};
const benchmark=read('data/mission-bench.json',process.argv[2]);
assert.equal(benchmark.freezeSHA256,digest(lock));
assert.equal(benchmark.schema,frozen.design.schema);
assert.equal(benchmark.trials.length,frozen.design.cards.length);
assert.ok(Date.parse(benchmark.startedAt)>=Date.parse(frozen.frozenAt));
for(const [index,trial] of benchmark.trials.entries()){
  const {sample,mode,packet,expected}=frozen.design.cards[index];
  assert.deepEqual([trial.sample,trial.mode,trial.expected],[sample,mode,expected]);
  assert.equal(trial.fields.answer,fieldDecision(packet));
  assert.equal(trial.guard.answer,guardDecision(packet));
  for(const arm of ['first','free']){
    const run=trial[arm];
    let i=0,matched=true;
    const fresh=await investigateAssignment({packet,overallFirst:arm==='first',
      generate:async({tools})=>{
        const t=run.rounds[i++];
        if(!isDeepStrictEqual(t.available,tools.map(s=>s.function.name)))matched=false;
        return {...t,content:t.calls?.length?'':run.answer};
      }});
    assert.equal(matched,true);
    assert.equal(i,run.rounds.length);
    assert.deepEqual(fresh.steps,run.steps);
    assert.equal(fresh.answer,run.answer);
    assert.equal(fresh.error,run.error);
    if(arm==='first')assert.equal(run.steps[0].tool,'website_overall');
    for(const t of run.rounds)assert.ok(t.inputTokens>0&&t.outputTokens>0&&t.outputTokens<=512);
  }
}
console.table(totals(benchmark.trials));
if(process.argv[3]==='--paired-only')process.exit(0);
const live=read('data/mission-browser.json',process.argv[3]);
assert.equal(live.requestsBeforeConsent,0);
assert.equal(live.publisher,publisher);
assert.equal(live.schema,'dispatch.browser.v1');
const files=['scripts/mission-browser.mjs','scripts/mission-mlx.mjs','scripts/model-worker.py','mission/remote.mjs',
  'mission/graph.mjs','exchange/peer.mjs','exchange/validator.mjs','exchange/audit.mjs',
  'runtime/action-transport.js','runtime/actions.js','runtime/runner.js','runtime/kernel.js','runtime/remote.js','evidence.mjs'];
assert.deepEqual(live.sha256,Object.fromEntries(files.map(file=>[file,digest(load(file))])));
assert.equal(live.trials.length,scenarios.length);
let observed=0;
const ids=new Set();
for(const [index,trial] of live.trials.entries()){
  const selection=scenarios[index];
  assert.equal(trial.mode,selection.mode);
  assert.equal(trial.sample,selection.sample);
  if(trial.error)continue;
  const {run}=trial;
  if(run.report){
    assert.deepEqual(run.rounds[0].calls,[{name:'website_dispatch',arguments:{}}]);
    for(const file of ['/agent-manifest.json','/dispatch.network.json','/links.json','/bridge/action-bridge.html']){
      assert.ok(trial.requests.includes(file));
    }
    assert.ok(!ids.has(run.report.requestId));ids.add(run.report.requestId);
    assert.deepEqual(trial.guard,checkRun(run,selection));
    await replay(run,selection);
    observed++;
  }
}
assert.ok(observed>0,'No observed publisher reads');
console.log('Browser records reproduced:',observed,'of',scenarios.length);
