// A single coordinator runs under the reference runtime with three independent,
// one-use read capabilities. No input from the model selects a report or URL.
import {ActionRegistry,AgentNetwork,TraceBus,validateNetwork} from '../runtime/index.js';
import {runAgent} from '../runtime/runner.js';
import {names,tools,validateDoc,review,branch} from './review.mjs';
const scope={base:'https://inquiry.invalid',network:'inquiry'};
export const instructions=`You collect evidence for a human reviewing late support replies. A separate checker makes the decision.
Get the missing records needed for a comparison with as few reads as possible. Required records are all ticket totals (counts), days covered in each window (periods), and the review rule version (policy). A null field in the opening report is missing. All three records are required. Reuse supplied values.
Only periods [28,28] and policy S4 are acceptable. If a read returns unavailable, if either period is short or if the version is different, stop. Further reads cannot help. Do not estimate a missing value.
You decide whether to call a tool, which to use and when to stop. Each read accepts no arguments and works once. When you stop, answer with exactly READY if all three acceptable records are present, otherwise WAIT. Do not explain.`;
export const question=brief=>'Which records should we retrieve for this review? Numeric counts are Q1 prior, Q1 current, Q2 prior, Q2 current. '+JSON.stringify(brief);
const prefix='website_';
const all=names.map(k=>prefix+k);
const manifest={allowed_peers:[],actions:{version:1,agentTools:names}};
function graph(){
  const network=new AgentNetwork({max_steps:4,llm_config:{model_name:'local/coordinator'},tools:[
    {name:'collector',instructions,tools:all,function:{description:'Gather evidence for one support review.'}},
    ...all.map(name=>({name,toolbox:name})),
  ]},scope.network);
  const check=validateNetwork(network);
  if(check.errors.length||check.externals.length||check.mcps.length||network.findFrontMan()!=='collector')throw new Error('Invalid graph.');
  return network;
}
export async function collect({id,brief,load,generate,signal,onRead=()=>{}}){
  review(brief);
  const actions=new ActionRegistry(),issued=new Set(),used=new Set(),seen=new Set();
  const rounds=[],receipts=[],observed={};
  const start=performance.now();
  let answer,error,serial=0;
  for(const name of names)actions.register(scope,{
    name,effect:'read',description:tools[name],
    inputSchema:{type:'object',properties:{},additionalProperties:false},
    async execute(){
      signal?.throwIfAborted();
      if(issued.has(name))throw new Error('Duplicate read.');
      issued.add(name);
      const doc=await load(id,name,signal);
      signal?.throwIfAborted();
      const value=validateDoc(id,name,doc,brief);
      return {ok:true,record:name,available:value!==null,value,production_action_authorized:false};
    }
  });
  const ctx={actions,network:graph(),manifest,trace:new TraceBus(),baseOrigin:scope.base,
    displayOrigin:'inquiry.invalid',frontMan:'collector',isTop:true,history:[],slyData:{},confirmWebsiteActions:async()=>false};
  ctx.llm={async chat({messages,tools:options}){
    signal?.throwIfAborted();
    for(const m of messages){
      if(m.role!=='tool'||seen.has(m.tool_call_id))continue;
      seen.add(m.tool_call_id);
      const name=m.name.slice(prefix.length),r=JSON.parse(m.content),e=r.result;
      if(!issued.has(name)||!r.requestId||r.status!=='succeeded'||r.action!==scope.base+'/'+scope.network+'#'+name||
        !e?.ok||e.record!==name||e.production_action_authorized!==false)throw new Error('Read failed.');
      observed[name]=e.value;
      receipts.push({name,value:e.value});
      await onRead({name,value:e.value});
    }
    const available=options.filter(t=>!used.has(t.function.name));
    const offered=available.map(t=>t.function.name);
    const r=await generate({messages,tools:available,observed:{...observed}});
    signal?.throwIfAborted();
    const {calls,inputTokens,outputTokens,finish}=r;
    rounds.push({available:offered,calls,inputTokens,outputTokens,finish});
    if(r.error||finish!=='stop'||!Array.isArray(calls))throw new Error('Malformed output.');
    for(const c of calls){
      if(!offered.includes(c.name)||used.has(c.name)||JSON.stringify(c.arguments)!=='{}')throw new Error('Rejected call.');
      used.add(c.name);
    }
    return {content:r.content,toolCalls:calls.map(c=>({id:'lookup-'+(++serial),type:'function',function:{name:c.name,arguments:'{}'}}))};
  }};
  try{
    const response=await runAgent(ctx,ctx.frontMan,question(brief),null,[]);
    answer=response.text.trim();
    if(!['READY','WAIT'].includes(answer))throw new Error('Invalid stop code.');
  }catch(e){
    signal?.throwIfAborted();
    error=['Malformed output.','Rejected call.','Invalid stop code.'].includes(e.message)?e.message:'Read failed.';
  }
  const result=review(brief,observed);
  return {rounds,receipts,answer,error,result,reads:issued.size,elapsedMs:+(performance.now()-start).toFixed(3)};
}
export function scripted(brief,arm){
  if(!['full','branch'].includes(arm))throw new Error('Unknown strategy.');
  return async({observed})=>{
    const next=arm==='branch'?branch(brief,observed):names.find(n=>!(n in observed));
    return {content:next?'':review(brief,observed).status==='complete'?'READY':'WAIT',
      calls:next?[{name:prefix+next,arguments:{}}]:[],inputTokens:0,outputTokens:0,finish:'stop'};
  };
}
export function recorded(run){
  let i=0;
  return async({tools})=>{
    const r=run.rounds[i++];
    if(!r||JSON.stringify(r.available)!==JSON.stringify(tools.map(t=>t.function.name)))throw new Error('Changed capabilities.');
    return {...r,content:r.calls?.length?'':run.answer};
  };
}
