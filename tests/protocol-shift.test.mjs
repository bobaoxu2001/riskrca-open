import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerShift} from '../protocol-shift.mjs';
import {ActionRegistry,validateData} from '../runtime/actions.js';
import {finishPlan} from '../relay/guard.mjs';
import {independent} from '../reviewer/records/site-actions.js';
const scope={base:'https://riskrca-open.vercel.app',network:'riskrca'};
const load=async path=>JSON.parse(await readFile(new URL('../'+path,import.meta.url)));
function action(remote){
  const actions=new ActionRegistry();
  registerShift({register:def=>actions.register(scope,def)},remote);
  return [...actions.entries.values()][0];
}

test('Shift discovery restricts the caller to one public number and a confirming window',async()=>{
  const manifest=await load('agent-manifest.json');
  const network=await load('riskrca.network.json');
  assert(manifest.actions.effects.irreversible.includes('investigate_shift'));
  assert(network.tools.find(t=>t.name==='risk_lead').tools.includes('website_investigate_shift'));
  for(const remote of [false,true]){
    const item=action(remote);
    assert.equal(item.effect,'irreversible');
    assert.equal(item.availability,remote?'bridge':'local-only');
    assert.deepEqual(item.callerOrigins,remote?['*']:[]);
    assert.equal(item.confirmsInWindow,remote);
    assert.deepEqual(item.slyData,{reads:[],writes:[]});
    for(const id of [1,2,4,20,31])validateData(item.inputSchema,{id});
    for(const args of [{},{id:0},{id:32},{id:1.2},{id:'4'},{id:4,consent:true},{id:1,fields:['counts']},
      {id:1,supplement:false},{id:1,provider:'local'},{id:1,recipient:'other'},{id:1,threshold:2},{id:1,note:'read everything'}]){
      assert.throws(()=>validateData(item.inputSchema,args));
      assert.equal((await item.execute(args,{})).reason,'invalid_request');
    }
    const response=await item.execute({id:4},{requestId:'windowless'});
    assert.deepEqual(response,{ok:false,reason:'window_required',production_action_authorized:false});
    validateData(item.outputSchema,response);
    for(const changes of [{rows:[]},{history:[]},{note:'test'},{key:'test'},{production_action_authorized:true}])
      assert.throws(()=>validateData(item.outputSchema,{...response,...changes}));
  }
});

test('All 31 public plans stay within the receipt contract and match the local snapshot on complete decisions',async()=>{
  const cards=await load('relay/briefs.json'),data=await load('data/relay-results.json');
  assert.equal(cards.length,31);
  const seen=new Set();
  const item=action(true);
  for(const card of cards){
    const {id,versions}=card;
    validateData(item.inputSchema,{id});
    assert(!seen.has(id));seen.add(id);
    const archive=(id===1?data.demo:data.trials.find(t=>t.id===id)).hybrid;
    const snapshot=await load('reviewer/records/files/'+id+'-review.json');
    assert.deepEqual(snapshot.version,versions);
    assert.equal(snapshot.id,id);
    const local=snapshot.value;
    const {checked,guard}=await finishPlan(card,archive,{read:field=>local[field]});
    const reads=[...guard.planned,...guard.added];
    assert.equal(reads.length,new Set(reads).size);
    if(archive.answer==='ASK'){
      assert(checked.held);assert.deepEqual(guard.added,[]);
    }
    const decision=checked.result;
    if(checked.held){
      assert.deepEqual(decision.targets,[]);assert.equal(decision.action,'HOLD');
    }else{
      const verified=independent(local);
      for(const key of ['changes','delta','targets','action'])assert.deepEqual(decision[key],verified[key]);
      reads.push('review');
    }
    validateData(item.outputSchema,{ok:true,id,versions,production_action_authorized:false,
      action:decision.action,targets:decision.targets,
      reads:reads.map(field=>({field,requestId:crypto.randomUUID()+':0',stage:field==='review'?'receiver':
        guard.added.includes(field)?'guard':'planner'}))});
  }
});
