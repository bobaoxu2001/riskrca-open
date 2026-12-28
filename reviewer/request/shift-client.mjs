// Portable caller kit. Copy this module unchanged into request/ with the
// organizer runtime in ../runtime/. No RiskRCA source or example data needed.
import {ActionRegistry} from '../runtime/actions.js';
import {ActionBridgeClient} from '../runtime/action-transport.js';
import {AgentNetwork,validateNetwork} from '../runtime/kernel.js';
import {TraceBus} from '../runtime/trace.js';
import {runAgent} from '../runtime/runner.js';

export const origin='https://riskrca-open.vercel.app',bridgeURL=origin+'/bridge/action-bridge.html';
const scope={base:origin,network:'riskrca'},lead='risk_lead';
const name='investigate_shift',tool='website_'+name,action=origin+'/riskrca#'+name;
const requireThat=(ok,message)=>{if(!ok)throw Error(message);};
const fields=['counts','periods','policy'];
const exact=(value,keys)=>value&&typeof value==='object'&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const validID=id=>Number.isInteger(id)&&id>=1&&id<=31;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const token=id=>typeof id==='string'&&id.endsWith(':0')&&uuid.test(id.slice(0,-2));
const rate=n=>Number.isFinite(n)&&Math.abs(n)<=100;
const failure='Unexpected or mismatched shift receipt.';
export function validateShift(receipt,{id,requestId}){
  requireThat(validID(id)&&token(requestId)&&receipt?.action===action&&receipt.requestId===requestId&&
    receipt.status==='succeeded'&&receipt.result?.production_action_authorized===false,failure);
  const r=receipt.result;
  if(r.ok===false){
    requireThat(exact(r,['ok','production_action_authorized','reason'])&&
      ['declined','withheld','timeout','stopped','read_failed'].includes(r.reason),failure);
    return {state:r.reason,receipt};
  }
  const keys=['ok','id','series','requestId','recipient','receiptId','versions','expiresAt','reads',
    'mode','action','targets','outcome','production_action_authorized'];
  if(r.outcome==='CHECKED')keys.push('delta','changes');
  requireThat(exact(r,keys)&&r.ok===true&&r.id===id&&r.series==='support-shift-8'&&r.requestId===requestId&&
    r.recipient===location.origin&&uuid.test(r.receiptId)&&!requestId.startsWith(r.receiptId)&&
    ['keyword','recorded model choices'].includes(r.mode)&&Array.isArray(r.targets)&&Array.isArray(r.reads)&&
    exact(r.versions,fields)&&fields.every(f=>Number.isSafeInteger(r.versions[f])&&r.versions[f]>=1),failure);
  const now=Date.now();
  requireThat(Number.isSafeInteger(r.expiresAt)&&r.expiresAt>now&&r.expiresAt<=now+110000,'Expired shift receipt.');
  const seen=new Set([requestId,r.receiptId+':0']),read=new Set();
  let guard=false;
  for(const row of r.reads){
    requireThat(exact(row,['field','requestId','stage'])&&token(row.requestId)&&!seen.has(row.requestId)&&
      !read.has(row.field)&&!read.has('review'),failure);
    if(row.field==='review')requireThat(row.stage==='receiver',failure);
    else requireThat(fields.includes(row.field)&&(row.stage==='guard'&&r.versions[row.field]>1||!guard&&row.stage==='planner'),failure);
    guard||=row.stage==='guard';
    read.add(row.field);seen.add(row.requestId);
  }
  if(r.outcome==='CHECKED'){
    requireThat(read.has('review')&&fields.every(f=>r.versions[f]===1||read.has(f))&&rate(r.delta)&&
      Array.isArray(r.changes)&&r.changes.length===2&&r.changes.every(rate)&&
      ['REVIEW_RATES','CHECK_MIX','REVIEW_BOTH','REVIEW_SEGMENTS','MONITOR'].includes(r.action)&&
      r.targets.every(i=>i===1||i===2)&&new Set(r.targets).size===r.targets.length,failure);
  }else{
    requireThat(['ASK','HOLD'].includes(r.outcome)&&!read.has('review')&&r.action==='HOLD'&&!r.targets.length,failure);
  }
  return {state:r.outcome.toLowerCase(),receipt};
}
async function documentAt(path,signal){
  const url=origin+path;
  const response=await fetch(url,{signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
  requireThat(response.ok&&response.url===url,'RiskRCA discovery failed.');
  const text=await response.text();
  requireThat(text.length<128000,'Unexpectedly large discovery document.');
  return JSON.parse(text);
}
async function discover(signal){
  const manifest=await documentAt('/agent-manifest.json',signal);
  const entry=manifest.networks?.find(n=>n.name===scope.network),a=manifest.actions;
  requireThat(entry?.front_man===lead&&entry.hocon==='./riskrca.network.json'&&a?.version===1&&
    a.bridge==='./bridge/action-bridge.html'&&a.agentTools.includes(name)&&a.effects.irreversible.includes(name)&&
    !manifest.coded_tools&&!manifest.allowed_peers?.length&&manifest.peer_policy?.mode==='closed',
    'No protected shift tool found.');
  const [graph,links]=await Promise.all([documentAt('/riskrca.network.json',signal),documentAt('/links.json',signal)]);
  const network=new AgentNetwork(graph,scope.network),validation=validateNetwork(network);
  const spec=network.classifyTool(tool);
  requireThat(!validation.errors.length&&!validation.externals.length&&!validation.mcps.length&&
    !Object.keys(links.networks?.riskrca??{}).length&&!network.linkSlots.size&&!Object.keys(network.links).length&&
    network.findFrontMan()===lead&&network.getAgentSpec(lead).tools.includes(tool)&&
    spec.kind==='toolbox'&&spec.spec.toolbox===tool&&!spec.spec.args&&!spec.spec.class,'Unexpected graph.');
  const frame=new ActionBridgeClient(bridgeURL,'RiskRCA');
  const close=()=>frame.dispose();
  signal.throwIfAborted();signal.addEventListener('abort',close,{once:true});
  try{
    await frame.connect(false,signal);signal.throwIfAborted();
    const items=(await frame.request('catalog')).filter(x=>x.name===name);
    const item=items[0],schema=item?.inputSchema,id=schema?.properties?.id;
    requireThat(items.length===1&&item.effect==='irreversible'&&item.availability==='bridge'&&
      !item.slyData?.reads?.length&&!item.slyData?.writes?.length&&item.outputSchema?.additionalProperties===false&&
      schema?.type==='object'&&schema.additionalProperties===false&&exact(schema.properties,['id'])&&
      schema.required?.length===1&&schema.required[0]==='id'&&id.type==='integer'&&id.minimum===1&&id.maximum===31,
      'Unexpected shift permissions.');
    return {network,manifest,item};
  }finally{signal.removeEventListener('abort',close);close();}
}
// No generic tool dispatcher, no caller-selected peer, URL, note or model.
// The runtime opens its permission window on a user gesture. See connect/page.mjs.
export async function requestShift({id,signal:external}){
  requireThat(validID(id),'Choose an integer from 1 to 31.');
  const deadline=AbortSignal.timeout(150000);
  const signal=external?AbortSignal.any([external,deadline]):deadline;
  signal.throwIfAborted();
  const {manifest,network,item}=await discover(signal);
  const actions=new ActionRegistry();
  let requestId,receipt;
  actions.register(scope,item,async(args,ctx)=>{
    signal.throwIfAborted();
    requireThat(!requestId&&exact(args,['id'])&&args.id===id,'Unexpected call.');
    requestId=ctx.requestId;
    const popup=new ActionBridgeClient(bridgeURL,'RiskRCA'),stop=()=>popup.dispose();
    const active=AbortSignal.any([signal,ctx.signal]);
    active.addEventListener('abort',stop,{once:true});
    try{
      await popup.connect(true,active);active.throwIfAborted();
      return await popup.request('execute',{name,requestId,args:{id}});
    }finally{active.removeEventListener('abort',stop);stop();}
  });
  const llm={async chat({tools,messages}){
    signal.throwIfAborted();
    const replies=messages.filter(m=>m.role==='tool');
    if(!replies.length){
      requireThat(!requestId&&tools.some(t=>t.function.name===tool),'No registered shift tool.');
      return {content:'',toolCalls:[{id:'one-shift',type:'function',function:{name:tool,arguments:JSON.stringify({id})}}]};
    }
    requireThat(!receipt&&replies.length===1&&replies[0].name===tool,'Unexpected shift response.');
    receipt=JSON.parse(replies[0].content);
    return {content:'Shift request finished.',toolCalls:[]};
  }};
  const displayOrigin=new URL(origin).host;
  const response=await runAgent({network,manifest,actions,trace:new TraceBus(),llm,isTop:false,frontMan:lead,
    maxSteps:3,baseOrigin:origin,displayOrigin,history:[],slyData:{}},lead,JSON.stringify({id}),null,[origin+'/riskrca']);
  signal.throwIfAborted();
  requireThat(response?.source?.origin===displayOrigin&&response.source.network===scope.network,'Wrong origin.');
  return validateShift(receipt,{id,requestId});
}
