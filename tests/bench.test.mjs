import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {cards} from '../bench/cards.mjs';
import {facts,labels,probe,read,question,rules,score,tools} from '../bench/probe.mjs';
import {metrics,replay,route} from '../bench/analysis.mjs';
import {rebuild} from '../reviewer/claim.mjs';

const bytes=readFileSync(new URL('../data/bench-v5.json',import.meta.url),'utf8');
const log=JSON.parse(bytes);
test('the frozen 30 synthetic cards have independent counts and a balanced policy key',()=>{
  assert.equal(new Set(cards.map(c=>JSON.stringify(c.rows))).size,30);
  assert.equal(new Set(cards.map(c=>c.id)).size,30);
  for(const name of Object.keys(labels))assert.equal(cards.filter(c=>c.expected===name).length,5);
  for(const c of cards){
    const d=facts(c);
    assert.equal(rules(d),c.expected);
    assert.equal(d.production_action_authorized,false);
    assert.doesNotMatch(question(c),/B[0-9]{2}|HOLD|GROUPS|RATES|BOTH|MONITOR|MIX/);
    for(const tool of Object.keys(tools)){
      const output=read(d,tool);
      assert.doesNotMatch(JSON.stringify(output),/action|verdict|HOLD|MONITOR|MIX|GROUPS|BOTH|RATES/);
      if(c.expected==='HOLD' && tool!=='windows')assert.equal(output.withheld,true);
    }
    if(c.coverage==='complete'){
      const independent=rebuild(c.rows,c.threshold);
      assert.equal(independent.verdict,d.verdict);
      assert.equal(independent.masked,d.segmentReview.masked);
    }
  }
});
test('the saved log contains the promised two model conditions, public data only and reproducible receipts',()=>{
  assert.doesNotMatch(bytes,/https?:|\/Users\/|\/home\/|\/private\/|\/tmp\/|<\/?think>|api_key|authorization|password/i);
  const stdout=execFileSync(process.execPath,[fileURLToPath(new URL('../scripts/bench-audit.mjs',import.meta.url))],{encoding:'utf8'});
  assert.match(stdout,/Gains 7 Losses 4 Distinct routes 7/);
  assert.match(stdout,/693d4585f55a43098964265cb2f6f81e610dae6289cec7a0af90cd83f31ff46c/);
  const m=metrics(log);
  assert.deepEqual([m.plain.correct,m.rules.correct,m.checks.correct],[8,30,11]);
  assert.deepEqual([m.plain.calls,m.rules.calls,m.checks.calls,m.checks.reads],[30,0,78,67]);
  assert.equal(route(log.trials[0].checks),'Groups → Contributions');
  assert.ok(score(' GROUPS ','GROUPS'));
  assert.ok(!score('GROUPS or MONITOR','GROUPS'));
  assert.ok(!score('groups','GROUPS'));
});
test('a changed receipt or rule decision breaks the replay',async()=>{
  const card=cards[0],trial=structuredClone(log.trials[0]);
  trial.checks.receipts[0].result.groups[0].changePP++;
  assert.equal((await replay(card,trial)).matches,false);
  trial.rules.answer='MIX';
  trial.checks.receipts[0].result.groups[0].changePP--;
  assert.equal((await replay(card,trial)).matches,false);
});
test('any first check, no checks and a batch are allowed, invalid operations are never dispatched',async()=>{
  const card=cards[0];
  const call=name=>({name:'website_'+name,arguments:{}});
  const run=(calls,enabled=true)=>{
    let used=false;
    return probe(card,enabled,async()=>{
      const batch=used?[]:calls;
      used=true;
      return {content:batch.length?'':'GROUPS',calls:batch,finish:'stop'};
    });
  };
  for(const names of [[],['groups'],['windows'],['contributions'],['groups','windows','contributions']]){
    const out=await run(names.map(call));
    assert.equal(out.error,undefined);
    assert.equal(out.receipts.length,names.length);
    assert.equal(out.answer,'GROUPS');
  }
  for(const choices of [[call('open_case')],[call('groups'),call('groups')],[{...call('windows'),arguments:{id:'B02'}}]]){
    const out=await run(choices);
    assert.ok(out.error);
    assert.equal(out.receipts.length,0);
  }
  assert.ok((await run([call('groups')],false)).error);
});
