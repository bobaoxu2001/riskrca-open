import {investigate} from './evidence.mjs';
// The chat engine has its own trace bus. The guided investigation and the peer
// reviewer use separate engines. Never treat model prose as an action receipt.
const tools = new Map([
  ['website_inspect_case','counts'], ['website_verify_evidence','checks'],
  ['website_attribute_change','breakdown'], ['website_review_strategy','strategy'],
]);

// The pinned reference runner emits a truncated preview for tool spans. Accept
// only an intact, typed prefix from our local registry. Unknown layouts provide
// no confirmation. Do not read the prompt, model text or action arguments.
export function readMarker(event, origin) {
  if(event.kind!=='tool'||event.phase!=='end'||event.status!=='ok'||!tools.has(event.tool))return;
  const prefix='{"action":'+JSON.stringify(origin+'/riskrca#'+event.tool.slice(8))+',"requestId":';
  if(!event.resultPreview?.startsWith(prefix))return;
  const match=/^"[a-f0-9-]+:\d+","status":"succeeded","result":\{"ok":true,"id":"(mix|drift|partial|offset|public)","threshold":([0-9.e+-]+),/.exec(event.resultPreview.slice(prefix.length));
  if(!match)return;
  const t=Number(match[2]);
  if(!Number.isFinite(t)||t<0||t>10)return;
  return {caseKey:match[1]+' at '+t+' pp',read:tools.get(event.tool)};
}

// Recompute a reference next to the reply. A successful read alone cannot
// certify the model's text or show that it selected the requested example.
export function referenceFor(key) {
  const m=/^(mix|drift|offset|public|partial) at ([0-9.e+-]+) pp$/.exec(key);
  if(!m||!Number.isFinite(+m[2])||+m[2]<0||+m[2]>10)return '';
  const d=investigate(m[1],{threshold:+m[2]});
  const fmt=v=>String(+v.toFixed(2));
  const signed=v=>(+v.toFixed(2)>0?'+':'')+fmt(v);
  const result=d.complete?`${signed(d.delta)} pp. Mix ${signed(d.mix)} pp, within ${signed(d.within)} pp.`:
    'Incomplete coverage. Withhold attribution.';
  return `${d.title} · ${fmt(d.baseline.rate)}% → ${fmt(d.current.rate)}%. ${result} ${d.action}`;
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
  let active;
  function reset(){
    active=null;reads.clear();note.textContent='';note.hidden=true;
  }
  document.querySelector('#ns-newchat')?.addEventListener('click',reset);
  engine.trace.addEventListener('event',({detail:event})=>{
    if(event.kind==='run'&&event.phase==='start'){
      reset();
      active=event.id;
      return;
    }
    if(!active)return;
    const marker=readMarker(event,location.origin);
    if(marker){
      if(!reads.has(marker.caseKey))reads.set(marker.caseKey,new Set());
      reads.get(marker.caseKey).add(marker.read);
    }
    if(event.kind!=='run'||event.phase!=='end'||event.id!==active)return;
    active=null;
    note.hidden=false;
    note.classList.toggle('caution',reads.size!==1||event.status!=='ok');
    if(event.status!=='ok')note.textContent='This turn did not finish. Use Run agents to check a public example without a provider.';
    else if(!reads.size)note.textContent='No confirmed case read on this turn. Check any figures with Run agents before relying on them.';
    else{
      const list=[...reads].map(([query,set])=>query+' · '+[...set].join(', ')).join(' / ');
      note.textContent='Reads this turn — '+list+'. '+(reads.size>1?'Keep these results separate. ':'')+'Confirm the case and threshold match your question.';
      for(const key of reads.keys()){
        const row=document.createElement('div');
        row.className='recomputed';
        row.textContent='Recomputed from public counts · '+referenceFor(key);
        note.append(row);
      }
    }
  });
}
