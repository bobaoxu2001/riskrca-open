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
export function readMarker(event, base, pageOrigin=globalThis.location?.origin) {
  if(event.kind!=='tool'||event.phase!=='end'||event.status!=='ok'||!tools.has(event.tool))return;
  // Use the manifest folder selected by the engine, never a base from a receipt.
  // ActionRegistry preserves subpaths and removes a trailing slash.
  let site;
  try {site=new URL(base);} catch {return;}
  if(!['https:','http:'].includes(site.protocol)||site.username||site.password||site.search||site.hash||
    (pageOrigin && site.origin!==pageOrigin))return;
  const action=site.href.replace(/\/$/,'')+'/riskrca#'+event.tool.slice(8);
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

export function observeChat(engine){
  const bar=document.querySelector('#agent-app .ns-inputbar');
  if(!bar)return;
  const note=document.createElement('div');
  note.id='turnEvidence';
  note.setAttribute('role','status');
  note.hidden=true;
  bar.before(note);
  const reads=new Map();
  let active,unconfirmed;
  function reset(){
    active=null;unconfirmed=false;reads.clear();note.textContent='';note.hidden=true;
  }
  document.querySelector('#ns-newchat')?.addEventListener('click',reset);
  engine.trace.addEventListener('event',({detail:event})=>{
    if(event.kind==='run'&&event.phase==='start'){
      reset();
      active=event.id;
      return;
    }
    if(!active)return;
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
    note.classList.toggle('caution',reports.length!==1||unconfirmed||event.status!=='ok'||reports.some(r=>r.caution));
    if(event.status!=='ok')note.textContent='This turn did not finish. Use Run agents to check a public example without a provider.';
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
  });
}
