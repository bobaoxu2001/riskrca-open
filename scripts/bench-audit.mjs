// Recompute scores from the recorded decisions, then exercise the real tools.
// The audit verifies consistency, not who produced a log.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {cards} from '../bench/cards.mjs';
import {instructions,question,score} from '../bench/probe.mjs';
import {metrics,replay,route} from '../bench/analysis.mjs';

const digest=s=>createHash('sha256').update(s).digest('hex');
const file=name=>readFileSync(new URL('../'+name,import.meta.url));
const lock=file('bench/freeze.json');
assert.equal(digest(lock),'4fa27c35dc3b82114c8e61a1c08e92d83aa21ce1db94c48daa2aa46a5e04e490','Unexpected study design');
const {design}=JSON.parse(lock);
// Audit the exact bytes used before a subsequent group-priority tie-break
// change. Re-run the checks below on the current checkout for compatibility.
for(const [name,hash] of Object.entries(design.sha256)){
  const source=['evidence.mjs','public-data.mjs'].includes(name)?'docs/recorded-v4/'+name:name;
  assert.equal(digest(file(source)),hash,'Changed source '+name);
}
assert.equal(instructions,design.system);
assert.equal(digest(JSON.stringify(cards.map(c=>[c.id,question(c),c.expected]))),design.questionDigest);
const raw=process.argv[2]?readFileSync(process.argv[2]):file('data/bench-v5.json');
const log=JSON.parse(raw);
assert.equal(log.schema,design.schema);
assert.equal(log.freezeSHA256,digest(lock));
assert.equal(log.model.weightsSHA256,design.weights);
assert.equal(log.model.temperature,0);
assert.equal(log.model.thinking,false);
assert.equal(log.model.toolFirst,false);
assert.equal(log.model.maxTokens,512);
assert.equal(log.trials.length,design.caseCount);
assert.ok(Date.parse(log.finishedAt)>=Date.parse(log.startedAt));
let gains=0,losses=0;
const paths=new Map();
for(const [i,trial] of log.trials.entries()){
  const card=cards[i];
  assert.equal(trial.id,card.id);
  const passed=r=>!r.error&&score(r.answer,card.expected);
  for(const arm of design.arms) {
    const r=trial[arm];
    assert.ok(Number.isFinite(r.elapsedMs)&&r.elapsedMs>=0);
    if(arm==='rules')continue;
    assert.ok(r.rounds.length>=1&&r.rounds.length<=(arm==='checks'?4:1));
    for(const round of r.rounds){
      assert.ok(Number.isSafeInteger(round.inputTokens)&&round.inputTokens>0);
      assert.ok(Number.isSafeInteger(round.outputTokens)&&round.outputTokens>0);
      if(arm==='plain')assert.deepEqual(round.available,[]);
    }
    if(arm==='plain')assert.deepEqual(r.receipts,[]);
  }
  assert.equal((await replay(card,trial)).matches,true,'Replay mismatch '+card.id);
  const path=route(trial.checks);
  paths.set(path,1+(paths.get(path)??0));
  gains+=Number(!passed(trial.plain)&&passed(trial.checks));
  losses+=Number(passed(trial.plain)&&!passed(trial.checks));
}
console.log('SHA-256',digest(raw));
console.table(metrics(log));
console.log('Gains',gains,'Losses',losses,'Distinct routes',paths.size);
console.table(Object.fromEntries(paths));
