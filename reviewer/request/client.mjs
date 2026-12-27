// Fixed read policy on the calling site. The standard runtime owns bridge
// discovery, the popup connection, graph dispatch and the outer tool receipt.
import {ActionRegistry} from '../runtime/actions.js';
import {registerRemoteActions} from '../runtime/action-transport.js';
import {AgentNetwork,validateNetwork} from '../runtime/kernel.js';
import {TraceBus} from '../runtime/trace.js';
import {runAgent} from '../runtime/runner.js';
import {verifyClaim} from '../claim.mjs';

const host='https://riskrca-open.vercel.app', networkName='riskrca', agent='risk_lead';
const tool='website_audit_dispatch', name='audit_dispatch',ref=host+'/riskrca#'+name;
const bridge='/bridge/action-bridge.html';
export const bridgeURL=host+bridge;
const requireThat=(ok,message)=>{if(!ok)throw new Error(message);};
async function readDocument(path,signal){
  const url=host+path;
  const response=await fetch(url,{signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'});
  requireThat(response.ok&&response.url===url,'RiskRCA discovery failed.');
  const text=await response.text();
  requireThat(text.length<128000,'Oversized network document.');
  return JSON.parse(text);
}

async function discover(signal){
  const manifest=await readDocument('/agent-manifest.json',signal);
  const entry=manifest.networks?.find(n=>n.name===networkName);
  requireThat(entry?.front_man===agent&&entry.hocon==='./riskrca.network.json'&&
    manifest.actions?.version===1&&manifest.actions.bridge==='.'+bridge&&
    manifest.actions.agentTools?.includes(name)&&manifest.actions.effects?.irreversible?.includes(name)&&
    !manifest.coded_tools&&!manifest.allowed_peers?.length&&manifest.peer_policy?.mode==='closed',
    'The protected Dispatch tool is unavailable.');
  const [graph,links]=await Promise.all([readDocument('/riskrca.network.json',signal),readDocument('/links.json',signal)]);
  const network=new AgentNetwork(graph,networkName), validation=validateNetwork(network);
  requireThat(!validation.errors.length&&!validation.externals.length&&!validation.mcps.length&&
    !Object.keys(links.networks?.[networkName]??{}).length&&!network.linkSlots.size&&!Object.keys(network.links).length&&
    network.findFrontMan()===agent&&network.getAgentSpec(agent).tools.includes(tool)&&
    network.classifyTool(tool).spec.toolbox===tool,'Unexpected RiskRCA graph.');
  const scope={base:host,network:networkName};
  const catalog=new ActionRegistry();
  signal.throwIfAborted();
  await registerRemoteActions(catalog,scope,manifest);
  signal.throwIfAborted();
  const item=catalog.entries.get(ref);
  requireThat(item?.availability==='bridge'&&item.effect==='irreversible'&&
    !item.slyData.reads.length&&!item.slyData.writes.length&&item.inputSchema.additionalProperties===false&&
    Object.keys(item.inputSchema.properties).sort().join(',')==='mode,sample','Unexpected request permissions.');
  return {network,manifest,scope,item};
}

function verifyResponse(receipt,selection){
  requireThat(receipt?.action===ref&&receipt.requestId&&receipt.status==='succeeded'&&
    receipt.result?.production_action_authorized===false,'The request ended without a confirmed result.');
  const r=receipt.result;
  if(!r.ok){
    if(['declined','stopped','timeout','read_failed'].includes(r.reason))return {state:r.reason,receipt};
    throw new Error('The publisher read did not complete. No result accepted.');
  }
  const p=r.report;
  requireThat(r.sample===selection.sample&&r.mode===selection.mode&&r.threshold===4&&
    p?.sample===r.sample&&p.mode===r.mode&&p.origin==='https://riskrca-publisher.vercel.app'&&
    p.network==='dispatch'&&p.tool==='website_fetch_report'&&p.requestId&&
    p.requestId!==receipt.requestId,'The publisher receipt did not match the selected report.');
  // The caller checks the answer independently of the sender's policy and of
  // RiskRCA's description. Both implementations get only the submitted counts.
  const packet=p.packet;
  const supplied=verifyClaim(packet,{requireV2:true});
  const rebuilt=verifyClaim({...packet,threshold:4},{requireV2:true});
  const policyOK=packet.threshold===4;
  const expected=rebuilt.correction;
  const failed=[...(policyOK?[]:['threshold']),...rebuilt.checks.filter(c=>!c.pass).map(c=>c.id)];
  const fields=supplied.valid&&packet.claim.targets.every(i=>packet.claim.statuses[i-1]==='REVIEW');
  requireThat(supplied.valid&&rebuilt.valid&&r.policyOK===policyOK&&r.measuredOK===rebuilt.ok&&
    r.fieldOK===fields&&r.publisherOK===(policyOK&&rebuilt.ok)&&
    JSON.stringify(failed)===JSON.stringify(r.failed)&&JSON.stringify(expected)===JSON.stringify(r.expected),
    'The returned recommendation failed the local cross-check.');
  return {state:'verified',receipt,packet,expected,failed,computed:rebuilt.computed};
}

export async function requestAudit({sample,mode,signal}){
  requireThat(Number.isInteger(sample)&&sample>=1&&sample<=9999&&typeof mode==='string'&&/^[a-z]{1,20}$/.test(mode),
    'Choose a public sample and a scenario.');
  signal.throwIfAborted();
  const {network,manifest,scope,item}=await discover(signal);
  const actions=new ActionRegistry();
  let issued=false,receipt;
  // Only this single action is registered. A cancellation disposes the actual
  // popup connection through the official transport and cannot issue a retry.
  actions.register(scope,item,(args,context)=>{
    signal.throwIfAborted();
    requireThat(!issued&&args.sample===sample&&args.mode===mode,'Unexpected read request.');
    issued=true;
    return item.execute(args,{...context,signal:AbortSignal.any([signal,context.signal])});
  });
  const llm={async chat({messages,tools}){
    signal.throwIfAborted();
    const replies=messages.filter(m=>m.role==='tool');
    if(!replies.length){
      requireThat(!issued&&tools.some(t=>t.function.name===tool),'The graph cannot call the selected action.');
      return {content:'',toolCalls:[{id:'one-report',type:'function',function:{name:tool,arguments:JSON.stringify({sample,mode})}}]};
    }
    requireThat(!receipt&&replies.length===1&&replies[0].name===tool,'Unexpected tool response.');
    receipt=JSON.parse(replies[0].content);
    return {content:'Report request finished.',toolCalls:[]};
  }};
  const displayOrigin=new URL(host).host;
  const response=await runAgent({network,manifest,actions,trace:new TraceBus(),llm,isTop:false,frontMan:agent,
    maxSteps:3,baseOrigin:host,displayOrigin,history:[],slyData:{}},agent,JSON.stringify({sample,mode}),null,[host+'/riskrca']);
  signal.throwIfAborted();
  requireThat(response?.source?.origin===displayOrigin&&response.source.network===networkName&&issued,
    'No RiskRCA receipt was returned.');
  return verifyResponse(receipt,{sample,mode});
}
