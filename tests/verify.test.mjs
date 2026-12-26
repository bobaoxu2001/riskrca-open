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
