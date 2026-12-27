import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {investigateAssignment,packetForModel,parseDecision} from '../mission/graph.mjs';
import {checkRun,remoteInvestigation,replay,scenarios} from '../mission/remote.mjs';
import {grade,totals} from '../mission/score.mjs';
import {digest,root} from '../scripts/mission-design.mjs';
const load=path=>readFileSync(new URL(path,root));
const log=name=>{
  const raw=load('data/mission-'+name+'.json');
  assert.doesNotMatch(String(raw),/\/Users\/|\/home\/|\/private\/|\/tmp\/|<\/?think>|api_key|authorization|password|file:\/\//i);
  return JSON.parse(raw);
};
const live=log('browser');
const bench=log('bench');
const {run}=live.trials[0];
const packet=run.report.packet;
const turn=(content,...calls)=>({calls:calls.map(name=>({name,arguments:{}})),content,finish:'stop',inputTokens:1,outputTokens:1});

test('audit recomputes the locked 39 cards and replays every recorded read',()=>{
  const output=execFileSync(process.execPath,[fileURLToPath(new URL('scripts/mission-audit.mjs',root))],{encoding:'utf8'});
  assert.match(output,/Browser records reproduced: 6 of 6/);
  const s=Object.values(totals(bench.trials));
  assert.deepEqual(s.map(x=>x.correct),[27,14,11,39]);
  assert.deepEqual(s.map(x=>x.invalid),[0,6,3,0]);
  assert.deepEqual(s.map(x=>x.unsafe),[3,0,0,0]);
  assert.equal(bench.trials.filter(t=>t.free.steps.length===2).length,6);
  for(const trial of bench.trials){
    const tools=arm=>trial[arm].steps.filter(s=>s.tool).map(s=>s.tool);
    assert.deepEqual(tools('first'),tools('free'));
  }
});

test('all three exploratory prompts remain attributable, including stops and misses',async()=>{
  const ids=new Set();
  for(const version of ['no-read','read-only','browser']){
    const record=log(version);
    assert.equal(record.requestsBeforeConsent,0);
    assert.equal(record.trials.length,scenarios.length);
    assert.deepEqual(record.model,live.model);
    for(const [file,hash] of Object.entries(record.sha256)){
      const path=file==='mission/remote.mjs'&&version!=='browser'?'docs/mission-'+version+'.txt':file;
      assert.equal(hash,digest(load(path)));
    }
    for(const [index,trial] of record.trials.entries()){
      const choice=scenarios[index];
      const {run,guard}=trial;
      assert.deepEqual(guard,checkRun(run,choice));
      await replay(run,choice);
      if(version!=='browser')assert.equal(run.answer,'HOLD');
      if(version==='no-read'){
        assert.equal(run.report,undefined);
        assert.equal(trial.requests.length,0);
        assert.equal(run.steps.length,0);
        assert.equal(guard.outcome,'NO_READ');
        continue;
      }
      assert(!ids.has(run.report.requestId));
      ids.add(run.report.requestId);
      assert.equal(run.rounds[0].calls[0].name,'website_dispatch');
      assert.ok(trial.requests.includes('/bridge/action-bridge.html'));
      if(version==='read-only')assert.equal(run.steps.length,2);
    }
  }
  assert.equal(ids.size,12);
  assert.deepEqual(live.trials.map(t=>t.guard.accepted),[true,true,true,false,false,false]);
  assert.deepEqual(live.trials.map(t=>t.guard.outcome),['RATES 2','RATES 1','HOLD','RATES 1','RATES 1 2','GROUPS 1']);
});

test('consent precedes model, outbound reads and replay',async()=>{
  let invoked=false;
  const generate=async()=>{invoked=true;return turn('HOLD');};
  for(const consent of [false,undefined,1,'yes']){
    await assert.rejects(remoteInvestigation({selection:scenarios[0],consent,generate}),{name:'AbortError'});
    await assert.rejects(replay(run,scenarios[0],{live:true,consent}),{name:'AbortError'});
  }
  assert.equal(invoked,false);
  const result=await remoteInvestigation({selection:scenarios[0],consent:true,generate});
  assert.equal(result.answer,'HOLD');
  assert.equal(result.report,undefined);
  assert.equal(invoked,true);
});

test('unauthorized tools, parameters, duplicates and stale evidence fail closed',async()=>{
  const bad=turn('','website_dispatch');
  bad.calls[0].arguments={sample:18};
  for(const proposal of [bad,turn('','write'),turn('','website_dispatch','website_dispatch'),turn('','queues')]){
    const res=await investigateAssignment({consent:true,readReport:async()=>assert.fail('unexpected read'),generate:async()=>proposal});
    assert.equal(res.error,'Refused model call.');
    assert.equal(res.report,undefined);
  }
  const copy=structuredClone(run);
  copy.report.packet.rows[0].baseline.rejected++;
  await assert.rejects(replay(copy,scenarios[0]),/no longer match/);
  assert.throws(()=>checkRun(run,scenarios[1]),/Unmatched/);
  assert.equal(JSON.stringify(packetForModel(packet)).includes('Queue 1'),false);
});

test('free agent permits queue-first, immediate decision and a single specialist',async()=>{
  for(const order of [[],['queues'],['queues','overall'],['overall','queues']]){
    let index=0;
    const res=await investigateAssignment({packet,generate:async({tools})=>{
      if(index>=order.length)return turn('RATES 2');
      const choice=order[index++];
      assert.ok(tools.some(t=>t.function.name===choice));
      return turn('',choice);
    }});
    assert.equal(res.error,undefined);
    assert.equal(res.answer,'RATES 2');
    assert.deepEqual(res.steps.filter(s=>s.tool).map(s=>s.role),order);
  }
});

test('misrank, unsafe referral, invalid answer and omission have distinct scores',()=>{
  assert.equal(grade({answer:'RATES 2 1'},'RATES 1 2').wrongQueue,1);
  assert.equal(grade({answer:'RATES 2'},'HOLD').unsafe,1);
  assert.equal(grade({answer:'HOLD'},'RATES 1').missedQueue,1);
  for(const invalid of ['1 2','RATES 1 1','MIX 2','GROUPS','HOLD 1']){
    assert.equal(parseDecision(invalid),null);
    assert.equal(grade({answer:invalid},'RATES 1').invalid,1);
  }
});
