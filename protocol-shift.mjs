// Site-owned authority. A remote registry cannot bypass this first-party gate.
// Prompt 1 authorizes the bounded reads. Prompt 2 releases a decision, never raw rows.
import {validateData} from './runtime/actions.js';

const series='support-shift-8',noWrite={production_action_authorized:false};
const object=(properties,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const oneOf=(...values)=>({type:'string',enum:values});
const idSpec={type:'integer',minimum:1,maximum:31,description:'One synthetic public support shift.'};
const inputSchema=object({id:idSpec});
export function shiftInput(args){
  try{validateData(inputSchema,args);return true;}catch{return false;}
}
const token={type:'string',minLength:1,maxLength:200};
const fields=['counts','periods','policy'];
const rate={type:'number',minimum:-100,maximum:100};
const outputSchema=object({
  ok:{type:'boolean'},production_action_authorized:{type:'boolean',enum:[false]},
  reason:oneOf('declined','withheld','timeout','stopped','invalid_request','window_required','duplicate_or_busy','read_failed'),
  id:idSpec,series:oneOf(series),requestId:token,receiptId:token,recipient:{type:'string',maxLength:512},
  expiresAt:{type:'integer',minimum:1},mode:oneOf('keyword','recorded model choices'),
  outcome:oneOf('ASK','HOLD','CHECKED'),action:oneOf('HOLD','REVIEW_RATES','CHECK_MIX','REVIEW_BOTH','REVIEW_SEGMENTS','MONITOR'),
  targets:{type:'array',maxItems:2,items:{type:'integer',minimum:1,maximum:2}},
  changes:{type:'array',minItems:2,maxItems:2,items:rate},delta:rate,
  versions:object(Object.fromEntries(fields.map(name=>[name,{type:'integer',minimum:1}]))),
  reads:{type:'array',maxItems:4,items:object({field:oneOf(...fields,'review'),requestId:token,stage:oneOf('planner','guard','receiver')})}
},['ok','production_action_authorized']);
const refused=reason=>({ok:false,reason,...noWrite});
const used=new Set();
let busy=false;
function element(name,value,id){
  const node=document.createElement(name);
  if(id)node.id=id;
  node.textContent=value;
  return node;
}
function consent(id,recipient,controller,seconds,remote){
  const {signal}=controller;
  if(!document.getElementById('shift-style')){
    const link=element('link','','shift-style');
    link.rel='stylesheet';link.href=new URL('./protocol-shift.css',import.meta.url).href;
    document.head.append(link);
  }
  const dialog=element('dialog','','shift-permission');
  dialog.setAttribute('aria-labelledby','shift-title');
  const title=element('h1','Investigate shift '+id+'?','shift-title');
  title.tabIndex=-1;title.autofocus=true;
  const target=element('strong',remote?'Requested by '+recipient:'Requested by this page for your selected chat provider');
  const detail=element('p','Allow up to four one-time public reads for this shift. Dispatch (riskrca-publisher.vercel.app) supplies totals and dates. Second Look (riskrca-review.vercel.app) supplies policy and an independent check.');
  const note=element('p','Rules or recorded choices select reads. The guard can fill stale fields after completion. No live inference, private rows or ticket changes. You decide separately whether to share. Expires in '+seconds+' seconds.');
  const buttons=element('div','');
  const yes=element('button','Allow reads','shift-approve'),no=element('button','Decline','shift-decline');
  yes.type=no.type='button';buttons.append(yes,no);
  dialog.append(element('small','RiskRCA   /   Synthetic support shift'),title,target,detail,note,buttons);
  const stop=()=>controller.abort(new DOMException('Permission denied',yes.hidden?'AbortError':yes.id==='shift-share'?'WithheldError':'DeclinedError'));
  no.onclick=stop;
  dialog.oncancel=e=>{e.preventDefault();stop();};
  dialog.onclose=stop;
  document.body.append(dialog);dialog.showModal();
  function wait(){
    signal.throwIfAborted();
    return new Promise((resolve,reject)=>{
      const abort=()=>reject(signal.reason);
      signal.addEventListener('abort',abort,{once:true});
      yes.onclick=e=>{
        if(!e.isTrusted||yes.hidden||!dialog.open||signal.aborted)return;
        signal.removeEventListener('abort',abort);yes.onclick=null;yes.hidden=true;
        no.textContent='Stop and discard';title.textContent='Checking shift '+id+'…';
        detail.textContent='No decision has been shared.';
        resolve();
      };
    });
  }
  return {wait,release(r){
    title.textContent='Share this decision?';
    target.textContent=remote?'Recipient  ·  '+recipient:'Recipient  ·  Your chat and its configured model provider';
    const decision=r.outcome==='CHECKED'?r.action.replaceAll('_',' ')+(r.targets.length?' · Queue '+r.targets.join(' → '):'')+
      ' · Changes '+r.changes.map(v=>v.toFixed(2)+' pp').join(' / ')+', overall '+r.delta.toFixed(2)+' pp':
      r.outcome==='ASK'?'Hold for clarification':'Hold for compatible evidence';
    detail.textContent='Shift '+id+' · '+decision+'.';
    note.textContent='Share this result, routing method, revision numbers and unsigned request IDs. Reads: '+
      (r.reads.map(row=>row.field).join(', ')||'none')+'. No raw counts or note. Declining discards the decision. Completed reads cannot be undone.';
    yes.id='shift-share';yes.textContent='Share decision';no.textContent='Keep private';
    yes.hidden=false;title.focus();dialog.scrollTop=0;
    return wait();
  },close(){dialog.onclose=null;dialog.close();dialog.remove();}};
}
async function local(path,signal){
  const url=new URL(path,import.meta.url);
  const response=await fetch(url,{credentials:'omit',redirect:'error',cache:'no-store',signal});
  if(!response.ok||response.url!==url.href)throw Error('Unavailable public shift.');
  return response.json();
}
async function run({id},{requestId,signal,callerOrigin},remote){
  if(typeof window==='undefined'||window!==window.top||remote&&(!window.opener||window.opener.closed||!callerOrigin))
    return refused('window_required');
  if(typeof requestId!=='string'||!requestId.length||requestId.length>200||busy||used.size>=512||used.has(requestId)||remote&&used.size)
    return refused('duplicate_or_busy');
  if(signal?.aborted)return refused('stopped');
  const recipient=remote?callerOrigin:location.origin;
  const seconds=remote?110:65,expiresAt=Date.now()+seconds*1000;
  const controller=new AbortController(),stop=()=>controller.abort();
  const expire=()=>controller.abort(new DOMException('Decision expired','TimeoutError'));
  const timer=setTimeout(expire,seconds*1000);
  const active=controller.signal;
  function check(){
    if(Date.now()>=expiresAt)expire();
    if(remote&&(!window.opener||window.opener.closed))stop();
    active.throwIfAborted();
  }
  busy=true;used.add(requestId);
  signal?.addEventListener('abort',stop,{once:true});
  window.addEventListener('pagehide',stop,{once:true});
  const watch=remote?setInterval(()=>{if(!window.opener||window.opener.closed)stop();},300):null;
  let prompt;
  try{
    prompt=consent(id,recipient,controller,seconds,remote);
    await prompt.wait();check();
    const [{investigate},briefs,data]=await Promise.all([import('./relay/investigate.mjs'),
      local('./relay/briefs.json',active),local('./data/relay-results.json',active)]);
    check();
    const card=briefs.find(c=>c.id===id),archive=(id===1?data.demo:data.trials.find(t=>t.id===id))?.hybrid;
    if(!card||!archive)throw Error('Missing shift.');
    const result=await investigate({card,archive,arm:'hybrid',approval:{id,series,clarified:false},signal:active});
    check();
    const d=result.decision;
    if(result.id!==id||result.series!==series||result.production_action_authorized!==false||
      result.held!==(d.action==='HOLD')||!['ASK','DONE'].includes(result.answer))throw Error('Unconfirmed check.');
    const reads=result.receipts.map(row=>{
      if(row.id!==id||row.series!==series)throw Error('Mismatched receipt.');
      return {field:row.field,requestId:row.requestId,stage:row.field==='review'?'receiver':
        result.guard.added.includes(row.field)?'guard':'planner'};
    });
    if(result.held!==!reads.some(r=>r.field==='review')||result.held&&d.targets.length||
      !result.held&&result.answer==='ASK')throw Error('Invalid hold.');
    const reply={ok:true,...noWrite,id,series,requestId,receiptId:crypto.randomUUID(),recipient,expiresAt,
      mode:result.mode,versions:card.versions,reads,outcome:result.held?result.answer==='ASK'?'ASK':'HOLD':'CHECKED',
      action:d.action,targets:d.targets,...(result.held?{}:{delta:d.delta,changes:d.changes})};
    validateData(outputSchema,reply);
    await prompt.release(reply);check();
    return reply;
  }catch(error){
    const reason=active.reason||error;
    return refused(({TimeoutError:'timeout',DeclinedError:'declined',WithheldError:'withheld'})[reason?.name]||
      (active.aborted?'stopped':'read_failed'));
  }finally{
    busy=false;clearInterval(watch);clearTimeout(timer);
    window.removeEventListener('pagehide',stop);signal?.removeEventListener('abort',stop);prompt?.close();
  }
}
// Only local chat consumes the original result. Never reconstruct a decision
// from a model reply or truncated trace text. No cross-document receipt store.
const turns=new Map();
export function takeShift(id){
  const value=turns.get(id);
  turns.delete(id);
  return value;
}
export function registerShift(actions,remote=false){
  actions.register({name:'investigate_shift',effect:'irreversible',inputSchema,outputSchema,timeoutMs:150000,
    description:'Investigate one public support shift. First approve bounded reads on Dispatch and Second Look, then approve returning the decision. Rules or recorded choices only. ASK and HOLD never assign a queue. No tickets move.',
    ...(remote?{availability:'bridge',callerOrigins:['*'],confirmsInWindow:true}:{}),
    async execute(args,context){
      if(!shiftInput(args))return refused('invalid_request');
      const result=await run(args,context,remote);
      if(!remote&&typeof window!=='undefined'&&context.requestId){
        if(turns.size>=12)turns.delete(turns.keys().next().value);
        turns.set(context.requestId,structuredClone({args,result}));
      }
      return result;
    }});
}
