// The reference bridge exposes this action in the catalog. Its strongest
// confirmation level opens a first-party window before a cross-origin read.
// No URL, consent bit, policy, free-form prompt or private row is an input.
import {validateData} from './runtime/actions.js';
import {auditReport,modes,threshold} from './exchange/audit.mjs';

const inputSchema={type:'object',required:['sample','mode'],additionalProperties:false,properties:{
  sample:{type:'integer',minimum:1,maximum:9999,description:'Public synthetic support report number.'},
  mode:{type:'string',enum:[...modes],description:'Scenario identifier. Use proposal for the volume-first example.'}
}};
export function dispatchInput(args){
  try{validateData(inputSchema,args);return true;}catch{return false;}
}

const refusal=reason=>({ok:false,reason,production_action_authorized:false});
// The runtime trace truncates results. Bind the complete local execution to
// its own request ID until the chat turn consumes it. Bridge calls stay isolated.
const localReceipts=new Map();
export function takeDispatch(requestId){
  const value=localReceipts.get(requestId);
  localReceipts.delete(requestId);
  return value;
}
const used=new Set();
let pending=false;
const text=(tag,value)=>{const el=document.createElement(tag);el.textContent=value;return el;};

function requestPermission({sample,mode},requester,controller,seconds){
  const {signal}=controller;
  if(!document.getElementById('risk-dispatch-style')){
    const style=document.createElement('link');
    style.id='risk-dispatch-style';style.rel='stylesheet';
    style.href=new URL('./protocol-dispatch.css',import.meta.url).href;
    document.head.append(style);
  }
  const dialog=document.createElement('dialog');
  dialog.id='dispatch-permission';
  dialog.setAttribute('aria-labelledby','dispatch-title');
  const heading=text('h1','Read one Dispatch report?');
  heading.id='dispatch-title';heading.tabIndex=-1;heading.autofocus=true;
  const connection=text('p','Requested by '+requester);
  const details=text('strong','Report '+sample+' · '+mode+' · '+threshold+' pp rule');
  const explanation=text('p','Send the sample number and scenario to riskrca-publisher.vercel.app. Return the public counts, checks and suggested review order to the requesting site.');
  const note=text('p','Synthetic data only. No private files, saved choices or model keys. No tickets move. This request expires after '+seconds+' seconds.');
  note.id='dispatch-note';
  const actions=document.createElement('div');
  const approve=text('button','Allow one read'),decline=text('button','Decline');
  approve.id='dispatch-approve';decline.id='dispatch-decline';
  approve.type=decline.type='button';actions.append(approve,decline);
  dialog.append(text('small','RiskRCA  /  Cross-site request'),heading,connection,details,explanation,note,actions);
  const cleanup=()=>{dialog.close();dialog.remove();};
  const answer=new Promise(resolve=>{
    const stop=()=>controller.abort(new DOMException('Dialog closed',approve.disabled?'AbortError':'DeclinedError'));
    signal.addEventListener('abort',()=>resolve(false),{once:true});
    dialog.addEventListener('cancel',e=>{e.preventDefault();stop();});
    dialog.addEventListener('close',stop,{once:true});
    decline.onclick=stop;
    approve.onclick=event=>{
      // A bridge request, a scripted click and a still-open tab are never consent.
      if(!event.isTrusted||signal.aborted||!dialog.open||approve.disabled)return;
      approve.disabled=true;approve.hidden=true;
      heading.textContent='Checking the report…';
      decline.textContent='Stop read';
      explanation.textContent='Waiting for fresh counts. Stopping now discards any result.';
      resolve(true);
    };
    document.body.append(dialog);dialog.showModal();
  });
  return {answer,cleanup};
}

async function execute(args,context,remote){
  const {requestId,signal,callerOrigin}=context;
  if(!dispatchInput(args))return refusal('invalid_request');
  if(typeof window==='undefined'||window.top!==window||
      (remote&&(!window.opener||window.opener.closed||!callerOrigin)))return refusal('window_required');
  if(typeof requestId!=='string'||!requestId.length||requestId.length>200||used.has(requestId)||
    used.size>=512||pending||(remote&&used.size))return refusal('duplicate_or_busy');
  if(signal?.aborted)return refusal('stopped');
  const input={sample:args.sample,mode:args.mode};
  pending=true;used.add(requestId);
  const controller=new AbortController(),stop=()=>controller.abort();
  // The local chat has a 90 s turn budget, including this custom dialog.
  const seconds=remote?105:60;
  const timer=setTimeout(()=>controller.abort(new DOMException('Request timed out','TimeoutError')),seconds*1000);
  signal?.addEventListener('abort',stop,{once:true});
  window.addEventListener('pagehide',stop,{once:true});
  const watch=remote?setInterval(()=>{if(!window.opener||window.opener.closed)stop();},300):null;
  let prompt;
  try{
    prompt=requestPermission(input,remote?callerOrigin:location.origin,controller,seconds);
    if(!await prompt.answer){
      controller.signal.throwIfAborted();
      return refusal('declined');
    }
    const {readReport}=await import('./exchange/peer.mjs');
    controller.signal.throwIfAborted();
    const report=await readReport({...input,signal:controller.signal,consent:true});
    controller.signal.throwIfAborted();
    const audit=auditReport(report.packet);
    if(!audit.verification.valid||!audit.correction)return refusal('invalid_report');
    return {ok:true,...input,threshold,report,
      fieldOK:audit.fieldOK,policyOK:audit.policyOK,measuredOK:audit.measuredOK,
      publisherOK:audit.ok,expected:audit.correction.claim,queues:audit.queues,
      failed:[...(audit.policyOK?[]:['threshold']),...audit.verification.checks.filter(c=>!c.pass).map(c=>c.id)],
      source:'unverified',production_action_authorized:false};
  }catch(error){
    const reason=controller.signal.reason||error;
    if(reason?.name==='TimeoutError')return refusal('timeout');
    if(reason?.name==='DeclinedError')return refusal('declined');
    return refusal(controller.signal.aborted?'stopped':'read_failed');
  }finally{
    pending=false;
    clearTimeout(timer);clearInterval(watch);
    signal?.removeEventListener('abort',stop);window.removeEventListener('pagehide',stop);
    prompt?.cleanup();
  }
}

export function registerDispatch(actions,remote=false){
  actions.register({
    name:'audit_dispatch',effect:'irreversible',inputSchema,timeoutMs:150000,
    description:'Request one user-approved cross-site read of a synthetic Dispatch report. A separate window asks before sending sample and mode. Check the returned publisherOK, expected assignment and failed fields against a fixed 4 pp policy. No ticket or policy changes.',
    ...(remote?{availability:'bridge',callerOrigins:['*'],confirmsInWindow:true}:{}),
    execute:async(args,context)=>{
      const result=await execute(args,context,remote);
      if(!remote&&dispatchInput(args)&&typeof window!=='undefined'&&context.requestId){
        if(localReceipts.size>=12)localReceipts.delete(localReceipts.keys().next().value);
        localReceipts.set(context.requestId,structuredClone({args,result}));
      }
      return result;
    }
  });
}
