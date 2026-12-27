// One coordinator chooses among public, single-use, argument-free reads.
// The caller fixes the permitted sites and report. No URLs reach the model.
import {ActionRegistry,AgentNetwork,TraceBus,validateNetwork} from '../runtime/index.js';
import {runAgent} from '../runtime/runner.js';
import {names,tools,validateBrief} from '../inquiry/review.mjs';
import {instructions,keywords} from '../inquiry/notes.mjs';

export const arms=['all','metadata','keyword','model','hybrid'];
export {keywords,instructions};
const base='https://relay.invalid',scope={base,network:'relay'};
const prefix='website_';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const manifest={allowed_peers:[],actions:{version:1,agentTools:names}};
function network(){
  const graph=new AgentNetwork({llm_config:{model_name:'local/collector'},max_steps:4,tools:[
    {name:'collector',instructions,tools:names.map(n=>prefix+n),
      function:{description:'Read the records requested by a support handover.'}},
    ...names.map(n=>({name:prefix+n,toolbox:prefix+n})),
  ]},scope.network);
  const check=validateNetwork(graph);
  if(check.errors.length||check.externals.length||check.mcps.length||graph.findFrontMan()!=='collector')throw new Error('Invalid collector.');
  return graph;
}
export function outdated(versions){
  if(!versions||Object.keys(versions).length!==3||!names.every(n=>Number.isSafeInteger(versions[n])&&versions[n]>=1))
    throw new Error('Invalid source revisions.');
  return names.filter(n=>versions[n]>1);
}
export function routeFor(note,arm='hybrid'){
  if(typeof note!=='string'||!note.trim()||note.length>2000||!arms.includes(arm))throw new Error('Invalid planning request.');
  if(arm==='hybrid')return keywords(note).ask?'model':'keyword';
  return arm;
}
export function recorded(run){
  let i=0;
  const generate=async({tools})=>{
    const r=run.rounds[i++];
    if(!r||!same(r.available,tools.map(t=>t.function.name)))throw new Error('Recording changed.');
    return {...r,content:r.calls?.length?'':run.answer};
  };
  generate.archive=run;
  return generate;
}
function scripted(route,note,versions){
  const spec=route==='keyword'?keywords(note):{ask:false,reads:route==='all'?names:outdated(versions)};
  let issued=false;
  return async()=>{
    const calls=issued?[]:spec.reads.map(n=>({name:prefix+n,arguments:{}}));
    issued=true;
    return {calls,content:calls.length?'':spec.ask?'ASK':'DONE',finish:'stop',inputTokens:0,outputTokens:0};
  };
}
export async function plan({note,arm='hybrid',versions,read,generate,signal,onRead=()=>{}}){
  const start=performance.now();
  signal?.throwIfAborted();
  const route=routeFor(note,arm);
  const ask=route==='model'?generate:scripted(route,note,versions);
  if(typeof ask!=='function'||typeof read!=='function')throw new Error('A reader and the selected planner are required.');
  const archive=generate?.archive;
  if(archive&&route!==archive.route)throw new Error('Changed route.');
  const actions=new ActionRegistry(),issued=new Set(),seen=new Set(),used=new Set();
  const rounds=[],receipts=[];
  let serial=0,answer,error;
  for(const name of names)actions.register(scope,{
    name,effect:'read',description:tools[name],
    inputSchema:{type:'object',properties:{},additionalProperties:false},
    async execute(){
      signal?.throwIfAborted();
      if(issued.has(name))throw new Error('Duplicate read.');
      issued.add(name);
      const value=await read(name);
      signal?.throwIfAborted();
      // Shape check only. The receiver checks compatibility with actual late counts.
      validateBrief({late:[0,0,0,0],counts:null,periods:null,policy:null,[name]:value});
      return {ok:true,record:name,value,available:value!==null,production_action_authorized:false};
    },
  });
  const ctx={network:network(),actions,manifest,trace:new TraceBus(),baseOrigin:base,displayOrigin:'relay.invalid',
    isTop:true,frontMan:'collector',history:[],slyData:{},confirmWebsiteActions:async()=>false};
  ctx.llm={async chat({messages,tools:available}){
    signal?.throwIfAborted();
    const turns=[{role:'system',content:instructions},{role:'user',content:note}];
    for(const m of messages.slice(2)){
      if(m.role==='assistant'){
        turns.push({role:'assistant',content:null,tool_calls:m.tool_calls});
        continue;
      }
      if(m.role!=='tool')throw new Error('Unexpected history.');
      const name=m.name.slice(prefix.length),r=JSON.parse(m.content),v=r.result;
      if(!issued.has(name)||!r.requestId||r.status!=='succeeded'||r.action!==base+'/relay#'+name||
        !v?.ok||v.record!==name||v.production_action_authorized!==false)throw new Error('Read failed.');
      const receipt={name,value:v.value};
      if(!seen.has(m.tool_call_id)){
        if(archive&&!same(receipt,archive.receipts[receipts.length]))throw new Error('Recording changed.');
        seen.add(m.tool_call_id);
        receipts.push(receipt);
        await onRead(structuredClone(receipt));
      }
      turns.push({role:'tool',name:m.name,tool_call_id:m.tool_call_id,content:JSON.stringify(receipt)});
    }
    const tools=available.filter(t=>!used.has(t.function.name)),offered=tools.map(t=>t.function.name);
    const r=await ask({messages:turns,tools,signal});
    signal?.throwIfAborted();
    const {calls,finish,inputTokens,outputTokens}=r;
    rounds.push({available:offered,calls,finish,inputTokens,outputTokens});
    if(r.error||finish!=='stop'||!Array.isArray(calls))throw new Error('Malformed output.');
    for(const call of calls){
      if(!offered.includes(call.name)||used.has(call.name)||JSON.stringify(call.arguments)!=='{}')throw new Error('Rejected call.');
      used.add(call.name);
    }
    return {content:r.content||'',toolCalls:calls.map(c=>({id:'read-'+(++serial),type:'function',function:{name:c.name,arguments:'{}'}}))};
  }};
  try{
    const r=await runAgent(ctx,ctx.frontMan,note,null,[]);
    answer=r.text.trim();
    if(!['DONE','ASK'].includes(answer))throw new Error('Invalid answer.');
    if(archive&&(!same(archive.rounds,rounds)||archive.answer!==answer||archive.receipts.length!==receipts.length))
      throw new Error('Recording changed.');
  }catch(e){
    signal?.throwIfAborted();
    error=['Recording changed.','Malformed output.','Rejected call.','Invalid answer.'].includes(e.message)?e.message:'Read or planner failed.';
  }
  return {route,answer,error,rounds,receipts,reads:issued.size,elapsedMs:+(performance.now()-start).toFixed(3)};
}
