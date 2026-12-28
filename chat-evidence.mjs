import {takeShift} from './protocol-shift.mjs';
import {takeDispatch} from './protocol-dispatch.mjs';
import {detailURL} from './exchange/receipt.mjs';
import {investigate,decisionNumber} from './evidence.mjs';
import {isPublicQuery} from './protocol-actions.mjs';
// The chat engine has its own trace bus. The guided investigation and the peer
// reviewer use separate engines. Never treat model prose as an action receipt.
const tools = new Map([
  ['website_inspect_case','counts'], ['website_verify_evidence','checks'],
  ['website_attribute_change','breakdown'], ['website_review_strategy','strategy'],
]);

// The pinned reference runner emits a truncated preview for tool spans. Accept
// only an intact, typed prefix from our local registry. Unknown layouts provide
// no confirmation. Do not read the prompt, model text or action arguments.
function actionRef(event,base,pageOrigin){
  if(event.kind!=='tool'||event.phase!=='end'||event.status!=='ok')return;
  // Use the manifest folder selected by the engine, never a base from a receipt.
  // ActionRegistry preserves subpaths and removes a trailing slash.
  let site;
  try {site=new URL(base);} catch {return;}
  if(!['https:','http:'].includes(site.protocol)||site.username||site.password||site.search||site.hash||
    (pageOrigin && site.origin!==pageOrigin))return;
  return site.href.replace(/\/$/,'')+'/riskrca#'+event.tool.slice(8);
}
export function readMarker(event,base,pageOrigin=globalThis.location?.origin){
  if(!tools.has(event.tool))return;
  const action=actionRef(event,base,pageOrigin);
  if(!action)return;
  const prefix='{"action":'+JSON.stringify(action)+',"requestId":';
  if(typeof event.resultPreview!=='string'||!event.resultPreview.startsWith(prefix))return;
  const match=/^"[a-f0-9-]+:\d+","status":"succeeded","result":\{"ok":true,"id":"([a-z0-9_-]+)","threshold":([0-9.e+-]+),/.exec(event.resultPreview.slice(prefix.length));
  if(!match)return;
  const t=Number(match[2]);
  if(!isPublicQuery({id:match[1],threshold:t}))return;
  return {caseKey:match[1]+' at '+t+' pp',read:tools.get(event.tool)};
}

// Recompute a reference next to the reply. A successful read alone cannot
// certify the model's text or show that it selected the requested example.
function caseFor(key) {
  const m=/^([a-z0-9_-]+) at ([0-9.e+-]+) pp$/.exec(key);
  if(!m||!isPublicQuery({id:m[1],threshold:+m[2]}))return;
  return investigate(m[1],{threshold:+m[2]});
}

function referenceText(d,includeAction=true) {
  const fmt=v=>String(+v.toFixed(2));
  const signed=(v,t=0)=>(v>0?'+':'')+String(+decisionNumber(v,t));
  const result=d.complete?`${signed(d.delta,d.threshold)} pp. Mix ${signed(d.mix)} pp, within ${signed(d.within)} pp.`:
    'Incomplete coverage. Withhold attribution.';
  const flags=d.segmentReview.items.filter(x=>x.flagged);
  const groups=flags.map(x=>x.name+' '+signed(x.delta,d.threshold)+' pp').join(', ');
  const comparison=Math.abs(d.delta)<d.threshold?'below':'at or above';
  const detail=flags.length ? ` The absolute overall change is ${comparison} ${d.threshold} pp. The adjusted check flags ${groups}.` : '';
  return `${d.title} · ${fmt(d.baseline.rate)}% → ${fmt(d.current.rate)}%. ${result}`+detail+(includeAction?' '+d.action:'');
}

export function referenceFor(key) {
  const d=caseFor(key);
  return d?referenceText(d):'';
}

function describeReads(key,reads){
  const d=caseFor(key);
  const labels=[...reads].map(name=>{
    if(name==='breakdown'&&!d.complete)return 'attribution withheld';
    if(name==='counts'&&reads.size===1)return 'counts only';
    return name;
  });
  const missingChecks=!reads.has('checks');
  const summary=key+' · '+labels.join(', ')+'.'+(missingChecks?' No evidence checks confirmed.':'');
  return {summary,reference:referenceText(d,!missingChecks),caution:missingChecks||!d.complete,
    recheck:missingChecks?{id:d.id,threshold:d.threshold}:null};
}

// Bind the exact public pair from the receipt. This run has its own engine and
// never adds reads to the chat turn or switches the investigation workspace.
function addRecheck(row,{id,threshold}){
  const label=id+' at '+threshold+' pp';
  const button=document.createElement('button');
  button.type='button';
  button.className='local-check';
  button.textContent='Run rule-based check · '+label;
  button.onclick=async()=>{
    button.disabled=true;
    button.textContent='Checking '+label+'…';
    try{
      const {runGuided}=await import('./protocol-guided.mjs');
      if(!button.isConnected)return;
      const {steps}=await runGuided(id,threshold);
      const decision=steps.at(-1).result;
      const result=document.createElement('div');
      result.className='local-check-result';
      result.textContent='Separate rule-based check · '+label+' · '+steps.length+' reads · '+
        decision.verdict+'. '+(decision.complete?'':'Attribution skipped. ')+decision.action;
      button.replaceWith(result);
    }catch{
      button.textContent='Check unavailable. Retry · '+label;
      button.disabled=false;
    }
  };
  row.prepend(button);
}

// A trace preview locates a local receipt. Neither model output nor a clipped
// tool preview can supply any of the counts, assignment or confirmation state.
function localMarker(event,base,take){
  const action=actionRef(event,base,location.origin);
  const preview=event.resultPreview;
  if(!action||typeof preview!=='string')return;
  const prefix='{"action":'+JSON.stringify(action)+',';
  if(!preview.startsWith(prefix))return;
  const suffix=preview.slice(prefix.length);
  if(suffix.startsWith('"status":"cancelled",'))return {state:'declined'};
  const id=/^"requestId":"([a-f0-9-]{36}:\d+)","status":"succeeded","result":/.exec(suffix)?.[1];
  if(!id)return;
  const receipt=take(id);
  if(!receipt)return;
  const {args,result:r}=receipt;
  if(JSON.stringify({action,requestId:id,status:'succeeded',result:r}).slice(0,240)!==preview)return;
  if(!r.ok)return {state:r.reason,...args};
  return {state:'verified',...args,outerId:id,result:r};
}
function shiftRow(marker){
  const row=document.createElement('div');
  row.className='shift-receipt dispatch-receipt';
  const r=marker.result;
  row.dataset.state=r?.outcome.toLowerCase()||marker.state||'unconfirmed';
  const label=marker.id?'Shift '+marker.id:'Shift';
  const detail={
    declined:'Permission declined. No shift read.',
    withheld:'Sharing declined. The decision was discarded.',
    stopped:'Request stopped. No decision accepted.',
    timeout:'Permission expired. No decision accepted.',
    read_failed:'Check failed. No decision accepted.',
    ASK:'Hold for clarification. No queue assigned.',
    HOLD:'Hold for compatible evidence. No queue assigned.'
  }[r?.outcome||marker.state];
  const decision=r?.outcome==='CHECKED'?r.action.replaceAll('_',' ')+
    (r.targets.length?' · '+r.targets.map(i=>'Queue '+i).join(' → '):'')+'.':'No confirmed shift decision.';
  row.textContent=label+' · '+(r?'Sharing approved · '+r.mode+' · '+r.reads.length+' record reads. ':'')+(detail||decision);
  return row;
}
function dispatchRow(marker){
  if(marker?.shift)return shiftRow(marker);
  const row=document.createElement('div');
  row.className='dispatch-receipt';
  row.dataset.state=marker?.state||'unconfirmed';
  const label=marker?.sample?'Dispatch '+marker.sample+' · '+marker.mode:'Dispatch';
  const r=marker?.result;
  if(!r){
    const detail={declined:'Permission declined. No publisher request.',stopped:'Request stopped. No report accepted.',
      timeout:'Request timed out. No report accepted.',read_failed:'Read failed. No report accepted.'}[marker?.state]
      ||'No verified receipt. Do not rely on the suggested queue.';
    row.textContent=label+' · '+detail;
    return row;
  }
  const route=c=>c.targets.map(i=>'Queue '+i).join(c.action==='REVIEW_SEGMENTS'?' + ':' → ')||'no queue';
  const sender=r.report.packet;
  const decision=!r.policyOK?'Policy conflict · preview only':r.publisherOK?'Matches local rule':'Assignment challenged';
  row.textContent=label+' · Read confirmed. '+decision+'. Sender at '+sender.threshold+' pp · '+route(sender.claim)+
    '. Local '+r.threshold+' pp · '+route(r.expected)+' ('+r.expected.action.replaceAll('_',' ').toLowerCase()+'). ';
  const link=document.createElement('a');
  link.href=detailURL(new URL('./exchange/',import.meta.url),{...marker,report:r.report,via:'RiskRCA chat'});
  link.textContent='Inspect receipt and counts →';link.target='_blank';link.rel='noopener noreferrer';
  row.append(link);
  return row;
}

export function observeChat(engine){
  const bar=document.querySelector('#agent-app .ns-inputbar');
  if(!bar)return;
  const note=document.createElement('div');
  note.id='turnEvidence';
  note.setAttribute('role','status');
  note.hidden=true;
  bar.before(note);
  const reads=new Map(),dispatch=[];
  let active,unconfirmed;
  function reset(){
    active=null;unconfirmed=false;dispatch.length=0;reads.clear();note.textContent='';note.hidden=true;
  }
  document.querySelector('#ns-newchat')?.addEventListener('click',reset);
  engine.trace.addEventListener('event',({detail:event})=>{
    if(event.kind==='run'&&event.phase==='start'){
      reset();
      active=event.id;
      return;
    }
    if(!active)return;
    if(event.kind==='tool'&&event.phase==='end'&&event.tool==='website_audit_dispatch')
      dispatch.push(localMarker(event,engine.top?.base,takeDispatch));
    if(event.kind==='tool'&&event.phase==='end'&&event.tool==='website_investigate_shift')
      dispatch.push({shift:true,...localMarker(event,engine.top?.base,takeShift)});
    if(event.kind==='tool'&&event.phase==='end'&&tools.has(event.tool)){
      const marker=readMarker(event,engine.top?.base,location.origin);
      if(!marker)unconfirmed=true;
      else{
        if(!reads.has(marker.caseKey))reads.set(marker.caseKey,new Set());
        reads.get(marker.caseKey).add(marker.read);
      }
    }
    if(event.kind!=='run'||event.phase!=='end'||event.id!==active)return;
    active=null;
    note.hidden=false;
    const reports=[...reads].map(([key,set])=>describeReads(key,set));
    note.classList.toggle('caution',reports.length+dispatch.length!==1||unconfirmed||event.status!=='ok'||
      reports.some(r=>r.caution)||dispatch.some(m=>m?.shift?m.result?.outcome!=='CHECKED':!m?.result?.publisherOK));
    if(dispatch.length&&(!reads.size||event.status!=='ok')){
      note.textContent=event.status==='ok'?'':'This turn did not finish. Only the tool outcomes below are confirmed.';
    }
    else if(event.status!=='ok')note.textContent='This turn did not finish. Use Run agents to check a public example without a provider.';
    else if(!reads.size)note.textContent='No confirmed case read on this turn. Check any figures with Run agents before relying on them.';
    else{
      const list=reports.map(r=>r.summary).join(' ');
      note.textContent='Reads this turn — '+list+' '+(unconfirmed?'Some reads could not be confirmed. ':'')+
        (reads.size>1?'Keep these results separate. ':'')+'Check the answer, case and threshold against your question.';
      for(const report of reports){
        const row=document.createElement('div');
        row.className='recomputed';
        row.textContent='Recomputed from public counts · '+report.reference;
        if(report.recheck)addRecheck(row,report.recheck);
        note.append(row);
      }
    }
    if(dispatch.length)note.prepend(...dispatch.map(dispatchRow));
  });
}
