import {returnLink} from './return.mjs';
import {investigate} from './investigate.mjs';
import {otari} from './provider.mjs';
import {review} from '../inquiry/review.mjs';
import {routeFor} from './planning.mjs';

const $=id=>document.getElementById(id);
const node=(tag,txt,cl)=>{const e=document.createElement(tag);e.textContent=txt;if(cl)e.className=cl;return e};
const fmt=n=>n.toLocaleString('en-US',{maximumFractionDigits:3});
const pp=n=>(n>0?'+':'')+fmt(n)+' pp';
const label=n=>({counts:'Ticket totals',policy:'Policy',periods:'Time windows',review:'Independent check'})[n];
const resultText=v=>v.action==='HOLD'?'Hold for review':v.targets.length?'Queue '+v.targets.join(' → Queue '):'Monitor only';
const live=()=>$('method').value==='live';
let current,card,run,br,cache,report,waiting=false,historyLog=[];
const choices=[...document.querySelectorAll('#options input')];
const chosen=()=>choices.filter(c=>c.checked).map(c=>c.value);
function refreshButton(){
 const request=chosen();
 $('clarify').disabled=!request.length;
 $('clarify').textContent=request.length===1?'Refresh '+label(request[0]).toLowerCase()+' →':'Refresh selected →';
}
function progress(key,reason){
 const site=['counts','periods'].includes(key)?'Dispatch':'Second Look';
 $('pending').hidden=false;
 $('pending').textContent=(reason==='guard'?'New version found · ':'')+site+' · '+label(key)+'…';
}
const readJSON=async path=>{
 const r=await fetch(path,{credentials:'omit',redirect:'error'});if(!r.ok)throw Error();return r.json();
};
function panel(state,title,message,detail){
 $('decision').dataset.state=state;$('step').textContent=title;$('verdict').textContent=message;$('why').textContent=detail;
}
function show(...names){
 const back=$('return-shift');
 const destination=names.includes('save')&&returnLink(report);
 back.hidden=!destination;
 back.onclick=destination?()=>{if(report&&returnLink(report)===destination)location.assign(destination);}:null;
 if(destination)$('consent').append(' Return only the public counts and checked result in an unsigned link.');
 for(const id of ['start','decline','stop','reset','clarify','save'])$(id).hidden=!names.includes(id);
 for(const id of ['method','case'])$(id).disabled=names.includes('stop');
 $('key').disabled=$('manual').disabled=names.includes('stop');
 $('options').hidden=!names.includes('clarify');
 if(!names.includes('stop'))$('pending').hidden=true;
}
function oneTable(facts,latest){
 const calc=review(facts);$('data').replaceChildren();
 $('overall').textContent=calc.delta==null?'':pp(calc.delta)+' overall';
 $('evidence').textContent=latest?'After the check':'Before the check';
 const table=node('table','');const head=table.createTHead().insertRow();
 for(const h of ['Queue','Prior','Recent','Change'])head.append(node('th',h));
 const body=table.createTBody();
 for(let i=0;i<2;i++){
  const row=body.insertRow();row.append(node('th','Q'+(i+1)));
  for(let j=i*2;j<i*2+2;j++){
   const td=row.insertCell(),n=facts.counts?.[j],late=facts.late[j];
   td.append(node('strong',n?fmt(late/n*100)+'%':'—'),node('span',fmt(late)+' / '+(n?fmt(n):'?')));
   if(latest&&n!==card.cache.counts?.[j])td.className='altered';
  }
  const td=row.insertCell();
  td.append(node('strong',calc.changes?pp(calc.changes[i]):'—'));
  if(calc.targets.includes(i+1))row.className='picked';
 }
 $('data').append(table);
 $('changes').hidden=!latest;
 if(latest){
   $('changes').replaceChildren();
   const before=review(card.cache),pairs=[0,1].map(i=>'Q'+(i+1)+'  '+(before.changes?pp(before.changes[i]):'—')+' → '+(calc.changes?pp(calc.changes[i]):'—'));
   $('changes').append(node('b','What changed?'),...pairs.map(x=>node('span',x)));
 }
}
function reset(){
 current?.abort();current=null;waiting=false;report=null;historyLog=[];
 const id=Number($('case').value);
 card=br.find(x=>x.id===id);
 $('key').value='';$('byok').hidden=!live();
 $('heading').textContent=id===1?'Same total. Different team?':'Which records need a second look?';
 $('identity').textContent='SHIFT / '+String(id).padStart(2,'0');$('note').textContent=card.note;
 $('proof').hidden=true;$('proof').open=false;$('receipts').replaceChildren();$('activity').replaceChildren();
 oneTable(card.cache,false);
 const before=review(card.cache);
 panel('ready','SAVED DECISION',resultText(before),'Check the saved recommendation against the latest records.');
 const route=routeFor(card.note,live()?'model':$('method').value);
 $('modeTitle').textContent=live()?'New inference · charges may apply':route==='model'?'Recorded model choices · live evidence':'Rule-based choices · live evidence';
 $('modeInfo').textContent=live()?'The synthetic note, tool definitions and retrieved values go to Otari (alibaba/qwen3.8-flash). Your key goes only to Otari and clears on use.':
  route==='model'?'Replay a real local Qwen3-4B run. The browser makes new read-only requests and checks the returned records.':'A keyword rule chooses which sources to read. No model is called.';
 $('consent').textContent='Share only this shift ID and record names with Dispatch and Second Look. '+($('manual').checked?'Ask before filling gaps.':'Check newer revisions automatically.')+(live()?' Include Otari inference.':' No key needed.');
 $('step').textContent='SAVED DECISION  /  '+(live()?'LIVE MODEL':route==='model'?'REPLAY + LIVE READS':'RULES + LIVE READS');
 $('start').textContent=live()?'Approve & run live →':'Approve & run →';$('start').disabled=false;$('decline').disabled=false;
 show('start','decline');
}
function stop(){
 current?.abort();current=null;waiting=false;report=null;$('key').value='';
 panel('stopped','NO ASSIGNMENT','Stopped','No partial result was used.');$('consent').textContent='Completed reads are listed below. No retries.';
 show('reset');
}
function receipt(r){
 const host=r.origin.includes('publisher')?'Dispatch':'Second Look';
 const line=node('div','✓  '+host+' · '+label(r.field));
 line.append(node('span',r.field==='review'?'matched':'v'+r.version));
 $('activity').append(line);
 const d=node('details','');d.append(node('summary',host+' / '+label(r.field)+' · Shift '+r.id),node('pre',JSON.stringify(r,null,2)));
 $('receipts').append(d);$('proof').hidden=false;
 const n=$('receipts').childElementCount;$('proofTitle').textContent='Inspect '+n+' tool receipt'+(n===1?'':'s');
}
async function start(clarified){
 if(current||clarified!==waiting)return;
 const controller=current=new AbortController(),signal=controller.signal;
 const arm=live()?'model':$('method').value;
 const fields=clarified?chosen():undefined;
 show('stop');$('activity').replaceChildren();$('receipts').replaceChildren();$('proof').hidden=true;$('proof').open=false;
 panel('running','REVIEW IN PROGRESS','Checking evidence…',clarified?'You selected '+fields.map(k=>label(k).toLowerCase()).join(', ')+'.':'Checking which sources the note calls for.');
 $('consent').textContent='No tickets will be moved.';
 try{
  let archive,generate;
  if(!clarified&&live()){
   if(!$('key').value.trim())throw Error('Enter your key or use the recorded choices.');
   generate=otari($('key').value);$('key').value='';
  }else if(!clarified&&routeFor(card.note,arm)==='model'){
   cache??=await readJSON('../data/relay-results.json');
   archive=(card.id===1?cache.demo:cache.trials.find(t=>t.id===card.id))[arm];
  }
  signal.throwIfAborted();
  run=await investigate({card,arm,approval:{id:card.id,series:'support-shift-8',clarified,fields,supplement:!$('manual').checked},
    fields,signal,archive,generate,clarified,onReceipt:receipt,onProgress:progress});
  signal.throwIfAborted();
  if(run.guard.clarify&&!clarified){
    waiting=true;historyLog.push(run);
    const changed=run.guard.remaining;
    const asking=run.answer==='ASK';
    panel('ask',asking?'AGENT ASKS FOR CLARIFICATION':'EXTRA READS NEED APPROVAL',asking?'Which records should we check?':'Newer evidence is available',
      changed.length?'New versions for '+changed.map(k=>label(k).toLowerCase()).join(' and ')+'. Confirm the scope below.':'The note is unclear. Select the evidence to refresh before deciding.');
    for(const c of choices){
      c.checked=changed.includes(c.value);
      c.disabled=false;
    }
    refreshButton();
    $('consent').textContent='A new request reads only your selection, then asks Second Look to verify a complete decision. No model call.';
    show('clarify','decline');
  }else if(run.held){
    const issue=run.decision.blockers?.map(label).join(' and ');
    panel('hold','CHECK PAUSED','Hold for review',run.guard.remaining.length?'Still missing '+run.guard.remaining.map(label).join(' and ')+'. Start a new check to change scope.':issue?issue+' unavailable or outside the required policy. Request a corrected record.':run.reason);
    $('consent').textContent='No assignment is authorized. Inspect the source before continuing.';show('reset');
  }else{
    const before=review(card.cache),after=run.decision;
    const facts={...card.cache,...Object.fromEntries(run.observations.map(r=>[r.name,r.value]))};
    oneTable(facts,true);
    const same=before.delta!=null&&after.delta===before.delta;
    const explanation=run.guard.added.length?'The first pass missed '+run.guard.added.map(k=>label(k).toLowerCase()).join(' and ')+'. The version check retrieved them before review.':card.id===1?'The same 1,920 late replies out of 12,000 tickets put Queue 1 at 16%. Only Queue 2 crosses four points.':
      'The independent calculation agrees on the rate changes and the order of review.';
    panel('done','SECOND LOOK CONFIRMED',after.targets.length?'Review '+resultText(after):resultText(after),explanation);
    $('consent').textContent=(same?'Overall change still '+pp(after.delta)+'. ':'')+'Human review only. No tickets moved.';
    report={...run,priorTurns:historyLog,source:card.cache,versions:card.versions,originalDecision:before,checkedFacts:facts};
    show('save','reset');
  }
 }catch(e){
   if(signal.aborted)return;
   panel('error','CHECK PAUSED','Hold for review',e.message.startsWith('Enter your key')?e.message:'Could not confirm this run. Check the connection or model settings and try again.');
   $('consent').textContent='No partial decision was used.';show('reset');
 }finally{
   if(current===controller){
     current=null;
     if(matchMedia('(max-width:760px)').matches)$('decision').scrollIntoView({block:'nearest'});
   }
 }
}
$('save').onclick=()=>{
 if(!report)return;
 const a=node('a','');a.download='shift-'+card.id+'-review.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$('case').onchange=()=>{history.replaceState(null,'','?case='+$('case').value);reset()};
$('manual').onchange=reset;choices.forEach(c=>c.onchange=refreshButton);
$('method').onchange=reset;$('reset').onclick=reset;
$('start').onclick=()=>start(false);$('clarify').onclick=()=>start(true);
$('stop').onclick=stop;
$('decline').onclick=()=>{
 $('key').value='';panel('declined','PERMISSION DECLINED','No decision','No new request was sent.');
 $('consent').textContent='No tickets moved.';show('reset');
};
try{
 br=await readJSON('./briefs.json');
 const wanted=Number(new URLSearchParams(location.search).get('case'));
 for(const {id} of br)$('case').add(new Option(id===1?'01 · Walkthrough':'Shift '+String(id).padStart(2,'0'),String(id)));
 $('case').value=String(br.find(x=>x.id===wanted)?.id??1);
 reset();
}catch{panel('error','UNAVAILABLE','Reload this page','The public handovers could not be loaded.');}
