import {ActionBridgeClient,sameOriginAsset} from '../runtime/action-transport.js';
import {ActionRegistry} from '../runtime/actions.js';
import {AgentNetwork,validateNetwork} from '../runtime/kernel.js';
import {RemoteRegistry} from '../runtime/remote.js';
import {runAgent} from '../runtime/runner.js';
import {TraceBus} from '../runtime/trace.js';
import {validateDoc} from '../inquiry/review.mjs';

const dispatch='https://riskrca-publisher.vercel.app',second='https://riskrca-review.vercel.app';
const lead='librarian',read='read_revision',tool='website_'+read;
const fields=['counts','periods','policy','review'];
export const destinations=Object.freeze({counts:dispatch,periods:dispatch,policy:second,review:second});
function requireThat(ok,message){if(!ok)throw new Error(message);}
const only=(list,value)=>Array.isArray(list)&&list.length===1&&list[0]===value;
async function doc(url,signal){
  const r=await fetch(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal,cache:'no-store'});
  requireThat(r.ok&&r.url===url,'Publisher unavailable. Check the connection and try again.');
  const data=await r.text();
  requireThat(data.length<65536,'Network document is too large.');
  return JSON.parse(data);
}
// One case, a fixed read-only allowlist and at most one request per record.
// No model-supplied arguments reach either site.
export function session(card,{approved=false,signal,onReceipt=()=>{},reuse=false,warmReceiver=false}={}){
  const {id,versions,cache}=card;
  requireThat(approved===true&&Number.isInteger(id)&&id>=1&&id<=31&&versions,'Select and approve one handover.');
  const used=new Set(),receipts=[],channels=new Map();
  const controller=new AbortController();
  const lifetime=signal?AbortSignal.any([signal,controller.signal]):controller.signal;
  function channel(origin){
    if(channels.has(origin))return channels.get(origin);
    const peer={};
    peer.ready=prepare(peer,origin,lifetime);
    // A speculative handshake must never cause an unhandled rejection.
    peer.ready.catch(()=>{});
    channels.set(origin,peer);
    return peer;
  }
  function close(){
    controller.abort();
    for(const peer of channels.values())peer.client?.dispose();
    channels.clear();
  }
  async function fetchRecord(field){
    requireThat(fields.includes(field)&&!used.has(field),'Unexpected or repeated record.');
    signal?.throwIfAborted();used.add(field);
    lifetime.throwIfAborted();
    // No connections before an approved read. For explicit two-site checks
    // open the second channel in parallel, but send no review until eligible.
    if(reuse&&warmReceiver&&destinations[field]===dispatch)channel(second);
    const peer=channel(destinations[field]);
    let r;
    try{r=await requestRecord({field,id,signal:lifetime,peer});}
    finally{
      if(!reuse){peer.client?.dispose();channels.delete(destinations[field]);}
    }
    signal?.throwIfAborted();
    const expected=field==='review'?versions:versions[field];
    requireThat(JSON.stringify(r.version)===JSON.stringify(expected)&&!receipts.some(x=>x.requestId===r.requestId),
      'Evidence revision or request ID mismatch.');
    if(field!=='review')validateDoc(id,field,{id,name:field,value:r.value},{...cache,[field]:null});
    receipts.push(r);onReceipt(r);
    return r.value;
  }
  return {read:fetchRecord,receipts,close};
}
async function prepare(peer,origin,signal){
  const name=origin===dispatch?'totals':'policy';
  const deadline=AbortSignal.timeout(25000);
  const active=signal?AbortSignal.any([signal,deadline]):deadline;
  active.throwIfAborted();
  const {folder,key}=RemoteRegistry.peerOf(origin+'/records/'+name,location.origin);
  // Only these pinned public endpoints can be opened. Validate every
  // declaration and schema before sending any ID, field or command.
  const client=peer.client=new ActionBridgeClient(folder+'/bridge/action-bridge.html','Support publisher');
  const [manifest,graph,links]=await Promise.all([
    doc(folder+'/agent-manifest.json',active),doc(folder+'/'+name+'.network.json',active),
    doc(folder+'/links.json',active),client.connect(false,active)
  ]);
  const entry=manifest.networks?.[0];
  requireThat(manifest.networks?.length===1&&entry.name===name&&entry.front_man===lead&&
    !manifest.coded_tools&&!manifest.allowed_peers?.length&&manifest.peer_policy?.mode==='closed'&&
    manifest.actions?.version===1&&only(manifest.actions.agentTools,read)&&only(manifest.actions.effects?.read,read),
    'Unexpected publisher capabilities.');
  const networkURL=sameOriginAsset(folder,entry.hocon),bridge=sameOriginAsset(folder,manifest.actions.bridge);
  requireThat(networkURL===folder+'/'+name+'.network.json'&&bridge===folder+'/bridge/action-bridge.html','Unexpected publisher files.');

  const network=new AgentNetwork(graph,name),validation=validateNetwork(network);
  const spec=network.classifyTool(tool);
  requireThat(!validation.errors.length&&!validation.externals.length&&!validation.mcps.length&&network.findFrontMan()===lead&&
    !Object.keys(links.networks?.[name]??{}).length&&!network.linkSlots.size&&!Object.keys(network.links).length&&
    network.config.tools.length===2&&only(network.getAgentSpec(lead).tools,tool)&&spec.kind==='toolbox'&&
    spec.spec.toolbox===tool&&!spec.spec.args&&!spec.spec.class,'Only a single public report read is permitted.');
  active.throwIfAborted();
  const items=await client.request('catalog'),item=items?.[0];
    requireThat(items?.length===1&&item.name===read&&item.effect==='read'&&item.availability==='bridge'&&
      !item.slyData?.reads?.length&&!item.slyData?.writes?.length&&item.inputSchema?.additionalProperties===false&&
      Object.keys(item.inputSchema.properties).sort().join(',')==='field,id','Unexpected report permissions.');
  return {name,origin,key,folder,manifest,network,item,client};
}
async function requestRecord({field,id,signal,peer}){
  const active=AbortSignal.any([signal,AbortSignal.timeout(25000)]);
  active.throwIfAborted();
  let receipt,issued=false;
  async function run(){
    const {name,origin,key,folder,manifest,network,item,client}=await peer.ready;
    active.throwIfAborted();
    requireThat(item.inputSchema.properties.field?.enum?.includes(field),'Record unavailable from this host.');
    const actions=new ActionRegistry();
    actions.register({base:folder,network:name},item,(args,{requestId})=>{
      active.throwIfAborted();
      requireThat(!issued&&args.id===id&&args.field===field,'Unrequested read.');
      issued=true;
      return client.request('execute',{name:read,args:{id,field},requestId});
    });
    const trace=new TraceBus();
    // A fixed read policy runs the publisher's graph. No model credentials needed.
    const llm={async chat({tools,messages}){
      active.throwIfAborted();
      const rows=messages.filter(m=>m.role==='tool');
      if(!rows.length){
        requireThat(!issued&&only(tools.map(x=>x.function.name),tool),'Unexpected tool request.');
        return {content:'',toolCalls:[{id:'public-report',type:'function',function:{name:tool,arguments:JSON.stringify({id,field})}}]};
      }
      requireThat(rows.length===1&&rows[0].name===tool&&!receipt,'Unexpected tool response.');
      receipt=JSON.parse(rows[0].content);
      return {content:'Public report received.',toolCalls:[]};
    }};
    const host=new URL(origin).host;
    const response=await runAgent({network,manifest,actions,trace,llm,isTop:false,frontMan:lead,
      maxSteps:3,baseOrigin:folder,displayOrigin:host,history:[],slyData:{}},lead,JSON.stringify({id,field}),null,[key]);
    const r=receipt?.result;
    requireThat(response?.source?.origin===host&&receipt?.requestId&&receipt.status==='succeeded'&&
      receipt.action===folder+'/'+name+'#'+read&&r?.ok===true&&r.id===id&&r.field===field&&r.series==='support-shift-8'&&
      r.production_action_authorized===false,'No valid receipt for the selected report.');
    return {origin,network:name,tool,requestId:receipt.requestId,id,field,version:r.version,series:r.series,value:r.value};
  }
  let abort;
  try{return await Promise.race([run(),new Promise((_,reject)=>{
    abort=()=>reject(active.reason);active.addEventListener('abort',abort,{once:true});
  })]);}
  finally{active.removeEventListener('abort',abort);}
}
