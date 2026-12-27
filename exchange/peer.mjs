import {ActionBridgeClient,sameOriginAsset} from '../runtime/action-transport.js';
import {ActionRegistry} from '../runtime/actions.js';
import {AgentNetwork,validateNetwork} from '../runtime/kernel.js';
import {RemoteRegistry} from '../runtime/remote.js';
import {runAgent} from '../runtime/runner.js';
import {TraceBus} from '../runtime/trace.js';
import {parseClaim} from './validator.mjs';
import {modes} from './audit.mjs';

// A publisher is enrolled at build time. Query strings cannot select an origin.
// A new deployment may register a compatible publisher without bundling its data.
export const publishers=Object.freeze({dispatch:'https://riskrca-publisher.vercel.app'});
const name='dispatch',lead='dispatcher',read='fetch_report',tool='website_'+read;
function requireThat(ok,message){if(!ok)throw new Error(message);}
const only=(list,value)=>Array.isArray(list)&&list.length===1&&list[0]===value;
async function doc(url,signal){
  const r=await fetch(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal,cache:'no-store'});
  requireThat(r.ok&&r.url===url,'Publisher unavailable. Check the connection and try again.');
  const data=await r.text();
  requireThat(data.length<65536,'Network document is too large.');
  return JSON.parse(data);
}
export async function readReport({publisher='dispatch',sample,mode,consent=false,signal}){
  requireThat(Object.hasOwn(publishers,publisher),'Unknown publisher.');
  const origin=publishers[publisher];
  requireThat(consent===true&&Number.isInteger(sample)&&sample>0&&sample<=9999&&modes.includes(mode),'Select a public report and approve the read.');
  const deadline=AbortSignal.timeout(25000);
  const active=signal?AbortSignal.any([signal,deadline]):deadline;
  active.throwIfAborted();
  const {folder,key}=RemoteRegistry.peerOf(origin+'/'+name,location.origin);
  const manifest=await doc(folder+'/agent-manifest.json',active);
  const entry=manifest.networks?.[0];
  requireThat(manifest.networks?.length===1&&entry.name===name&&entry.front_man===lead&&
    !manifest.coded_tools&&!manifest.allowed_peers?.length&&manifest.peer_policy?.mode==='closed'&&
    manifest.actions?.version===1&&only(manifest.actions.agentTools,read)&&only(manifest.actions.effects?.read,read),
    'Unexpected publisher capabilities.');
  const networkURL=sameOriginAsset(folder,entry.hocon),bridge=sameOriginAsset(folder,manifest.actions.bridge);
  requireThat(networkURL===origin+'/dispatch.network.json'&&bridge===origin+'/bridge/action-bridge.html','Unexpected publisher files.');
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
      Object.keys(item.inputSchema.properties).sort().join(',')==='mode,sample','Unexpected report permissions.');
    requireThat(item.inputSchema.properties.mode?.enum?.includes(mode),'The publisher does not offer this scenario. Try the original proposal or checked report.');
    const actions=new ActionRegistry();
    actions.register({base:origin,network:name},item,(args,{requestId})=>{
      active.throwIfAborted();
      requireThat(!issued&&args.sample===sample&&args.mode===mode,'Unrequested read.');
      issued=true;
      return client.request('execute',{name:read,args:{sample,mode},requestId});
    });
    const trace=new TraceBus();
    // A fixed read policy runs the publisher's graph. No model credentials needed.
    const llm={async chat({tools,messages}){
      active.throwIfAborted();
      const rows=messages.filter(m=>m.role==='tool');
      if(!rows.length){
        requireThat(!issued&&only(tools.map(x=>x.function.name),tool),'Unexpected tool request.');
        return {content:'',toolCalls:[{id:'public-report',type:'function',function:{name:tool,arguments:JSON.stringify({sample,mode})}}]};
      }
      requireThat(rows.length===1&&rows[0].name===tool&&!receipt,'Unexpected tool response.');
      receipt=JSON.parse(rows[0].content);
      return {content:'Public report received.',toolCalls:[]};
    }};
    const host=new URL(origin).host;
    const response=await runAgent({network,manifest,actions,trace,llm,isTop:false,frontMan:lead,
      maxSteps:3,baseOrigin:origin,displayOrigin:host,history:[],slyData:{}},lead,JSON.stringify({sample,mode}),null,[key]);
    const r=receipt?.result;
    requireThat(response?.source?.origin===host&&receipt?.requestId&&receipt.status==='succeeded'&&
      receipt.action===origin+'/'+name+'#'+read&&r?.ok===true&&r.sample===sample&&r.mode===mode&&
      r.production_action_authorized===false,'No valid receipt for the selected report.');
    const packet=parseClaim(JSON.stringify(r.packet),{requireV2:true});
    // Allow empty or ranked assignments and report policy differences explicitly.
    // The receiver enforces its own threshold via auditReport before any acceptance.
    return {origin,network:name,tool,requestId:receipt.requestId,sample,mode,packet};
  }
  try{return await Promise.race([run(),new Promise((_,reject)=>active.addEventListener('abort',()=>reject(active.reason),{once:true}))]);}
  finally{client.dispose();}
}
