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
export function session(card,{approved=false,signal,onReceipt=()=>{}}={}){
  const {id,versions,cache}=card;
  requireThat(approved===true&&Number.isInteger(id)&&id>=1&&id<=31&&versions,'Select and approve one handover.');
  const used=new Set(),receipts=[];
  async function fetchRecord(field){
    requireThat(fields.includes(field)&&!used.has(field),'Unexpected or repeated record.');
    signal?.throwIfAborted();used.add(field);
    const r=await requestRecord({field,id,signal});
    signal?.throwIfAborted();
    const expected=field==='review'?versions:versions[field];
    requireThat(JSON.stringify(r.version)===JSON.stringify(expected)&&!receipts.some(x=>x.requestId===r.requestId),
      'Evidence revision or request ID mismatch.');
    if(field!=='review')validateDoc(id,field,{id,name:field,value:r.value},{...cache,[field]:null});
    receipts.push(r);onReceipt(r);
    return r.value;
  }
  return {read:fetchRecord,receipts};
}
async function requestRecord({field,id,signal}){
  const origin=destinations[field],name=origin===dispatch?'totals':'policy';
  const deadline=AbortSignal.timeout(25000);
  const active=signal?AbortSignal.any([signal,deadline]):deadline;
  active.throwIfAborted();
  const {folder,key}=RemoteRegistry.peerOf(origin+'/records/'+name,location.origin);
  const manifest=await doc(folder+'/agent-manifest.json',active);
  const entry=manifest.networks?.[0];
  requireThat(manifest.networks?.length===1&&entry.name===name&&entry.front_man===lead&&
    !manifest.coded_tools&&!manifest.allowed_peers?.length&&manifest.peer_policy?.mode==='closed'&&
    manifest.actions?.version===1&&only(manifest.actions.agentTools,read)&&only(manifest.actions.effects?.read,read),
    'Unexpected publisher capabilities.');
  const networkURL=sameOriginAsset(folder,entry.hocon),bridge=sameOriginAsset(folder,manifest.actions.bridge);
  requireThat(networkURL===folder+'/'+name+'.network.json'&&bridge===folder+'/bridge/action-bridge.html','Unexpected publisher files.');
  const [graph,links]=await Promise.all([doc(networkURL,active),doc(folder+'/links.json',active)]);
  const network=new AgentNetwork(graph,name),validation=validateNetwork(network);
  const spec=network.classifyTool(tool);
  requireThat(!validation.errors.length&&!validation.externals.length&&!validation.mcps.length&&network.findFrontMan()===lead&&
    !Object.keys(links.networks?.[name]??{}).length&&!network.linkSlots.size&&!Object.keys(network.links).length&&
    network.config.tools.length===2&&only(network.getAgentSpec(lead).tools,tool)&&spec.kind==='toolbox'&&
    spec.spec.toolbox===tool&&!spec.spec.args&&!spec.spec.class,'Only a single public report read is permitted.');
  const client=new ActionBridgeClient(bridge,'Support publisher');
  let receipt,issued=false;
  async function run(){
    await client.connect(false,active);
    const items=await client.request('catalog'),item=items?.[0];
    requireThat(items?.length===1&&item.name===read&&item.effect==='read'&&item.availability==='bridge'&&
      !item.slyData?.reads?.length&&!item.slyData?.writes?.length&&item.inputSchema?.additionalProperties===false&&
      Object.keys(item.inputSchema.properties).sort().join(',')==='field,id','Unexpected report permissions.');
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
  try{return await Promise.race([run(),new Promise((_,reject)=>active.addEventListener('abort',()=>reject(active.reason),{once:true}))]);}
  finally{client.dispose();}
}
