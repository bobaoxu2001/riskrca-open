import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AgentNetwork, ActionRegistry, TraceBus } from '../runtime/index.js';
import { runAgent } from '../runtime/runner.js';
import { registerActions } from '../bridge/bridge-actions.js';
import { GuidedPolicy } from '../protocol-guided.mjs';
import { verify } from '../reviewer/verify.mjs';

// Only the test harness loads the sender's graph and reads, without external I/O.
const json = async file => JSON.parse(await readFile(new URL('../' + file, import.meta.url), 'utf8'));
const manifest = await json('agent-manifest.json');
const graph = await json(manifest.networks[0].hocon);
async function collect(id, threshold = 2) {
  const scope = { base:'https://example.invalid', network:'riskrca' };
  const actions = new ActionRegistry();
  registerActions({ register: spec => actions.register(scope, spec) });
  const trace = new TraceBus(), llm = new GuidedPolicy(trace, id, threshold);
  const context = {network:new AgentNetwork(structuredClone(graph), scope.network),
    manifest, actions, trace, llm, isTop:false, history:[], frontMan:'risk_lead',
    baseOrigin:scope.base, displayOrigin:new URL(scope.base).host};
  await runAgent(context, context.frontMan, 'Review ' + id, null, []);
  return llm.steps;
}
const mix = await collect('mix'), drift = await collect('drift'), partial = await collect('partial');

function rejects(steps, options = {id:'mix'}, failed) {
  const report = verify(steps, options);
  assert.equal(report.ok, false);
  assert.equal(report.peerOK, false);
  assert.equal(report.production_action_authorized, false);
  assert.ok(report.checks.some(c => c.pass === false && (!failed || c.id === failed)), JSON.stringify(report));
}

test('actual bridge reads reconstruct both standardization paths and the interval', () => {
  for (const [steps, id, verdict, oldWeights, oldRates, mixPP, ratePP, limits] of [
    [mix, 'mix', 'MIX_SHIFT', 8, 17, 8, -1, [6.09, 7.91]],
    [drift, 'drift', 'RATE_SHIFT', 13, 9, 0, 4, [3.13, 4.87]],
  ]) {
    const before = structuredClone(steps);
    const report = verify(steps, {id});
    assert.ok(report.ok && report.peerOK);
    assert.deepEqual(report.checks.map(c => c.id), ['route','identity','authority','counts','interval','attribution','decision']);
    const d = report.computed;
    assert.deepEqual([d.atOldWeights,d.atOldRates,d.mix,d.within], [oldWeights,oldRates,mixPP,ratePP]);
    assert.deepEqual([d.baseline,d.current,d.delta], [9,9+mixPP+ratePP,mixPP+ratePP]);
    assert.deepEqual(d.ci.map(x => +x.toFixed(2)), limits);
    assert.equal(d.verdict, verdict);
    assert.equal(d.material, true);
    assert.equal(report.production_action_authorized, false);
    assert.equal(report.claim, null);
    assert.deepEqual(steps, before);
    const withMetadata = steps.map(s => ({...s, receipt:{requestId:'example'}}));
    assert.deepEqual(verify(withMetadata,{id}),report);
  }
});

test('incomplete inputs support a consistent stop, with no split or accepted claim', () => {
  const report = verify(partial, {id:'partial'});
  assert.equal(report.peerOK, true);
  assert.equal(report.ok, true);
  const d = report.computed;
  assert.deepEqual([d.mix,d.within,d.atOldRates,d.atOldWeights], [null,null,null,null]);
  assert.deepEqual([d.complete,d.material,d.verdict], [false,false,'INSUFFICIENT']);
  assert.deepEqual(d.ci.map(x => +x.toFixed(2)), [-8.72, 7.24]);
  const attempted = verify(partial,{id:'partial',claim:{mix:0,within:d.delta}});
  assert.equal(attempted.ok,false);
  assert.equal(attempted.claim.balanced,true);
  assert.equal(attempted.claim.pass,false);
});

test('threshold sensitivity is checked at both endpoints and around the two observed deltas', async () => {
  for (const id of ['mix','drift','partial']) {
    const change = {mix:7, drift:4, partial:0.741404986469}[id];
    for (const threshold of [0,change,change+1e-6,10]) {
      const steps = await collect(id, threshold);
      const report = verify(steps,{id,threshold});
      assert.ok(report.peerOK);
      assert.equal(report.computed.material, id !== 'partial' && threshold <= change);
      if (id !== 'partial' && threshold > change) assert.equal(report.computed.verdict,'MONITOR');
    }
  }
});

test('balanced false attribution fails independently of peer consistency', () => {
  const claim = {mix:0,within:7};
  const report = verify(mix,{id:'mix',claim});
  assert.equal(report.peerOK,true);
  assert.equal(report.ok,false);
  assert.deepEqual(report.claim,{pass:false,balanced:true,...claim});
  assert.equal(report.checks.at(-1).id,'claim');
  const accurate = verify(mix,{id:'mix',claim:{mix:8,within:-1}});
  assert.ok(accurate.ok && accurate.claim.pass && accurate.claim.balanced);
  for (const bad of [{}, {mix:1,within:1}, {mix:8,within:'-1'}, {mix:NaN,within:7}, {mix:Infinity,within:0}, []]) {
    const result = verify(mix,{id:'mix',claim:bad});
    assert.equal(result.peerOK,true);
    assert.equal(result.claim.pass,false);
    assert.equal(result.claim.balanced,false);
  }
});

test('missing, mixed, reordered or extra roles and cross-case substitution fail', () => {
  rejects(mix.slice(0,3));
  rejects([...mix,mix[0]]);
  rejects([mix[0],mix[2],mix[1],mix[3]]);
  rejects([{...mix[0],agent:'strategist'},...mix.slice(1)]);
  rejects([{...mix[0],tool:'website_open_case'},...mix.slice(1)]);
  rejects([mix[0],drift[1],mix[2],mix[3]],{id:'mix'},'identity');
  rejects([partial[0],partial[1],mix[2],partial[2]],{id:'partial'},'route');
  rejects(mix,{id:'drift'},'identity');
  rejects(mix,{id:'mix',threshold:5},'identity');
  rejects(mix.map(s => ({...s,result:{...s.result,id:'drift',title:'Rate drift'}})),{id:'drift'},'counts');
});

test('every result must describe the requested read and deny production actions', () => {
  for (let i=0; i<mix.length; i++) {
    for (const [key,value] of Object.entries({ok:1,title:'Other',threshold:3,source:'Public aggregate',
      units:'Basis points', production_action_authorized:true,delta:17})) {
      const changed = structuredClone(mix);
      changed[i].result[key] = value;
      rejects(changed);
    }
    for (const flag of [null,0,'false',true]) {
      const changed = structuredClone(mix);
      changed[i].result.production_action_authorized = flag;
      rejects(changed,{id:'mix'},'authority');
    }
  }
  rejects([{...mix[0],production_action_authorized:true},...mix.slice(1)]);
});

test('every required value is present, including nested counts and case metadata', () => {
  function* paths(obj, prefix = []) {
    if (obj && typeof obj === 'object') for (const [key,value] of Object.entries(obj)) {
      yield [...prefix, key];
      yield* paths(value, [...prefix,key]);
    }
  }
  for (const [steps,id] of [[mix,'mix'],[partial,'partial']]) {
    for (const path of paths(steps)) {
      const bad = structuredClone(steps);
      const leaf = path.pop();
      delete path.reduce((object,key) => object[key],bad)[leaf];
      assert.equal(verify(bad,{id}).peerOK,false, [...path,leaf].join('.'));
    }
  }
});

test('adulterated source counts, coverage, exclusions, flags and intervals fail', () => {
  for (const mutate of [
    r => r[0].baseline.rejected++,
    r => { r[0].current.n *= 2; r[1].current.n *= 2; },
    r => { r[0].baseline.rate = 9.9; r[1].baseline.rate = 9.9; },
    r => { r[1].ci.reverse(); },
    r => { r[1].ci[0] += 0.1; },
    r => { r[1].ci = [null,null]; },
    r => { r[1].checks[3].pass = false; },
    r => { r[1].checks.reverse(); },
    r => { r[1].complete = r[3].complete = false; },
    r => { r[1].verdict = r[3].verdict = 'MONITOR'; },
    r => { r[1].material = r[3].material = false; },
    r => { r[3].summary = 'Inconsistent report'; },
    r => { r[3].mix = 8; },
    r => { r[2].segments[0].baseline.n++; r[2].segments[1].baseline.n--; },
    r => { r[2].segments[0].baseline.rejected++; r[2].segments[1].baseline.rejected--; },
  ]) {
    const bad = structuredClone(mix);
    mutate(bad.map(s => s.result));
    rejects(bad);
  }
  for (const mutate of [
    r => { r[0].baseline.unknown = r[1].baseline.unknown = 0; },
    r => { r[0].current.date = r[1].current.date = '2026-08-04'; },
    r => { r[1].checks[0].pass = true; },
    r => { r[1].complete = r[2].complete = true; },
  ]) {
    const bad = structuredClone(partial);
    mutate(bad.map(s => s.result));
    rejects(bad,{id:'partial'});
  }
});

test('a peer cannot hide a changed split behind a correct total or changed segment contributions', () => {
  for (const mutate of [
    r => { r.mix = 0; r.within = 7; },
    r => { r.segments[1].mix++; r.segments[1].within--; },
    r => { r.segments[0].baseline.weight++; },
    r => { r.segments[0].current.rate++; },
    r => { r.segments[0].delta = 1; },
    r => { r.segments[0].mix++; r.segments[1].mix--; },
  ]) {
    const bad = structuredClone(mix);
    mutate(bad[2].result);
    rejects(bad,{id:'mix'},'attribution');
  }
});

test('malformed input fails without throwing or granting authority', () => {
  for (const bad of [null, undefined, 'mix', {}, 1, true, [], Array(4), [null,...mix.slice(1)]])
    rejects(bad);
  for (const bad of [null, {}, false, {id:'constructor'}, {id:'__proto__'}, {id:'custom'}, {id:5},
    ...[NaN,null,Infinity,-1,10.01,'2'].map(threshold => ({id:'mix',threshold}))])
    rejects(mix,bad);
  const broken = structuredClone(mix);
  Object.defineProperty(broken[1],'result',{get(){throw Error('malformed');}});
  rejects(broken);
});

test('offsetting shifts trigger two separate reviews at a flat total', async () => {
  for (const threshold of [0,2,10]) {
    const steps=await collect('offset',threshold);
    const report=verify(steps,{id:'offset',threshold});
    assert.ok(report.ok,JSON.stringify(report.checks));
    const d=report.computed;
    assert.deepEqual([d.baseline,d.current,d.mix,d.within,d.delta],[15,15,0,0,0]);
    assert.deepEqual([d.verdict,d.masked,d.action],['MONITOR',true,'REVIEW_SEGMENTS']);
    assert.deepEqual(d.screen.map(s=>[s.name,s.flagged,s.delta]),[['A',true,20],['B',true,-20]]);
    assert.equal(verify(steps,{id:'offset',threshold,claim:{mix:2,within:-2}}).claim.pass,false);
  }
});

test('NYC requests rebuild the published counts and borough-specific action',async()=>{
  for (const [threshold,verdict,action] of [[2,'RATE_SHIFT','REVIEW_RATES'],[4,'MONITOR','REVIEW_SEGMENTS'],[10,'MONITOR','MONITOR']]){
    const steps=await collect('public',threshold);
    const review=verify(steps,{id:'public',threshold});
    assert.ok(review.peerOK,JSON.stringify(review.checks));
    const d=review.computed;
    assert.deepEqual([d.verdict,d.action],[verdict,action]);
    assert.deepEqual([d.delta,d.mix,d.within].map(x=>+x.toFixed(6)),[3.513419,.137367,3.376052]);
    assert.deepEqual(d.screen.map(s=>s.name),['Bronx','Brooklyn']);
    assert.equal(verify(steps,{id:'public',threshold,claim:{mix:d.mix,within:d.within}}).ok,true);
    steps[2].result.segments[0].baseline.rejected--;
    rejects(steps,{id:'public',threshold},'counts');
  }
});

test('the independent action check rejects stale or out-of-scope recommendations',async()=>{
  for (const [id,threshold,expected,wrong] of [
    ['drift', 3, /from Established first/, 'Review matched examples from New first. Check labels and policy history before proposing a change.'],
    ['drift', 4, /from New first/, drift.at(-1).result.action],
    ['public', 2, /both boroughs/, 'Compare closure timestamps and request volumes in Brooklyn before changing staffing.'],
    ['public', 3, /in Brooklyn before changing staffing/, 'Compare closure timestamps and request volumes in both boroughs before changing staffing.'],
    ['public', 4, /in Brooklyn before changing staffing/, 'Review the flagged groups separately. Check labels and compare matched examples before changing policy.'],
  ]) {
    const steps=await collect(id,threshold);
    const strategy=steps.at(-1).result;
    assert.match(strategy.action, expected);
    assert.equal(verify(steps,{id,threshold}).ok,true);
    strategy.action=wrong;
    rejects(steps,{id,threshold},'decision');
    assert.match(verify(steps,{id,threshold}).checks.at(-1).detail,expected);
  }
});

test('replacing only the strategy or the action in its receipt cannot pass',async()=>{
  for (const [id,threshold] of [['mix',2],['drift',2],['partial',2],['offset',2],['public',2],['drift',5],['public',10]]){
    const steps=await collect(id,threshold);
    const strategy=steps.at(-1);
    strategy.receipt={result:structuredClone(strategy.result)};
    assert.ok(verify(steps,{id,threshold}).ok);
    strategy.receipt.result.action='Change policy now.';
    rejects(steps,{id,threshold},'route');
    delete strategy.receipt;
    strategy.result.action='Change policy now.';
    rejects(steps,{id,threshold},'decision');
  }
});

test('three-case receipts cannot silently disable group checks and require explicit archival mode',async()=>{
  for(const id of ['mix','drift','partial']){
    const steps=await collect(id,5);
    steps[0].result.examples=steps[0].result.examples.filter(x=>['mix','drift','partial'].includes(x.id));
    if(id==='drift') steps.at(-1).result.action='Keep monitoring and repeat the comparison on the next matched window.';
    for(const allowLegacy of [false,undefined,'true',1]){
      const refused=verify(steps,{id,threshold:5,allowLegacy});
      assert.equal(refused.peerOK,false);
      assert.equal(refused.computed,null);
      assert.equal(refused.policy,'legacy-three-case');
      assert.match(refused.checks.find(c=>c.id==='identity').detail,/archive/);
    }
    const report=verify(steps,{id,threshold:5,allowLegacy:true});
    assert.ok(report.peerOK,JSON.stringify(report.checks));
    assert.equal(report.policy,'legacy-three-case');
    assert.deepEqual(report.computed.screen,[]);
    assert.equal(report.computed.masked,false);
    if(id==='drift') assert.equal(report.computed.action,'MONITOR');
  }
  const bad=await collect('offset',2);
  bad[0].result.examples=bad[0].result.examples.slice(0,3);
  rejects(bad,{id:'offset'},'identity');
  const old=await collect('drift',4);
  old[0].result.examples=old[0].result.examples.slice(0,3);
  old.at(-1).result.action=drift.at(-1).result.action;
  rejects(old,{id:'drift',threshold:4},'identity');
  assert.equal(verify(old,{id:'drift',threshold:4,allowLegacy:true}).peerOK,true);
  const modern=await collect('drift',4);
  assert.equal(verify(modern,{id:'drift',threshold:4,allowLegacy:true}).policy,'current-five-case');
  modern.at(-1).result.action=drift.at(-1).result.action;
  rejects(modern,{id:'drift',threshold:4,allowLegacy:true},'decision');
});
