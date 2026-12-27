import {names,review,code} from './review.mjs';
import {collect,recorded,scripted} from './agent.mjs';
import {metrics} from './score.mjs';

const $=id=>document.getElementById(id);
const labels={counts:'Totals',periods:'Periods',policy:'Policy'};
const sources={counts:'ticket totals',periods:'window coverage',policy:'policy version'};
const text=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e;};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const status=(kind,value)=>{$('state').dataset.state=kind;$('state').textContent=value;};
const num=n=>n.toLocaleString('en-US');
const pp=n=>(n>0?'+':'')+Number(n.toFixed(3))+' pp';
const briefTitle=b=>names.filter(n=>b[n]===null).map(n=>labels[n]).join(' + ')||'Records supplied';
const read=async(url,signal)=>{
  const r=await fetch(url,{signal,cache:'no-store',credentials:'omit',redirect:'error'});
  if(!r.ok)throw new Error('Document unavailable.');
  return r.json();
};
let reports,card,archive,active;
let history=[],observed={},suggestion='',trace=[];
async function log(signal){
  if(!archive)archive=(await read('../data/inquiry-results.json',signal)).trials;
  return archive;
}
const load=(id,name,signal)=>{
  if(!Number.isInteger(id)||!names.includes(name)||id!==card.id)throw new Error('Unknown report.');
  return read('./evidence/'+id+'-'+name+'.json',signal);
};
function display(){
  const brief=card.brief,facts={...brief,...observed};
  const r=review(brief,observed);
  const pair=i=>num(facts.late[i])+' / '+(facts.counts?num(facts.counts[i]):'?');
  $('queues').replaceChildren();
  for(let i=0;i<2;i++){
    const tr=document.createElement('tr');
    tr.append(text('th','Queue '+(i+1)),text('td',pair(i*2)),text('td',pair(i*2+1)),text('td',r.changes?pp(r.changes[i]):'—'));
    $('queues').append(tr);
  }
  for(const k of names){
    const readAlready=Object.hasOwn(observed,k);
    const v=facts[k];
    const label=v===null?(readAlready?'Unavailable':'Missing'):k==='periods'?v.join(' vs ')+' days':k==='counts'?'Both queues covered':v+(v==='S4'?' · 4 pp threshold':' · outdated');
    const el=$(k+'-value');
    el.textContent=label+(v!==null&&readAlready?' · read':'');
    el.classList.toggle('missing',v===null||r.blockers.includes(k));
    $(k).disabled=!!active||readAlready||r.status==='blocked';
  }
  $('badge').textContent='Independent check · '+({open:'More evidence needed',blocked:'Evidence blocked',complete:'Records complete'})[r.status];
  $('badge').parentNode.dataset.status=r.status;
  let headline='HOLD',why;
  if(r.status==='blocked'){
    const k=r.blockers[0];
    why=facts[k]===null?'The source has no '+sources[k]+'. Request a complete record before comparing rates.':
      k==='periods'?'These windows cover '+facts.periods.join(' and ')+' days. Wait for two complete 28-day windows.':
      'The report uses S3. Get the approved S4 rule before assigning a review.';
  }else if(r.status==='open'){
    why='Missing '+r.missing.map(k=>sources[k]).join(', ')+'. No queue can be recommended yet.';
  }else if(r.action==='HOLD'){
    why='Collect a larger sample before comparing rates.';
  }else{
    headline=r.targets.length?'Review Queue '+r.targets.join(', then Queue '):'Monitor only';
    why='Overall change '+pp(r.delta)+'. Queue 1 changed by '+pp(r.changes[0])+' and Queue 2 by '+pp(r.changes[1])+'.';
    if(r.action==='REVIEW_SEGMENTS')why+=' The shifts cancel out in the total.';
  }
  $('verdict').textContent=headline;
  $('why').textContent=why;
  $('tally').textContent='Report '+card.id+' · '+history.length+' read'+(history.length===1?'':'s');
  const path=[];
  for(const x of history){
    const value=labels[x.name]+(x.value===null?' unavailable':'');
    if(x.parallel&&path.length)path[path.length-1]+=' + '+value;
    else path.push(value);
  }
  $('path').textContent=path.length?path.join(' → '):'No records requested';
  $('model').textContent=suggestion;
  $('receipt').textContent=JSON.stringify({id:card.id,brief,reads:history,trace,guard:r},null,2);
  for(const b of ['full','branch','replay'])$(b).disabled=!!active;
  $('stop').hidden=!active;
}
function clear(){
  active?.abort();
  active=null;
  history=[];observed={};trace=[];suggestion='';
}
function reset(){
  clear();
  card=reports.find(c=>c.id===Number($('case').value));
  display();
  status('initial','Original report · no evidence files requested for this view.');
}
const single=name=>async({observed:seen})=>Object.hasOwn(seen,name)
  ?{content:'WAIT',calls:[],finish:'stop'}:{content:'',calls:[{name:'website_'+name,arguments:{}}],finish:'stop'};
async function start(mode){
  const manual=names.includes(mode);
  if(active)return;
  if(!manual)clear();
  const controller=active=new AbortController(),signal=controller.signal;
  const timed=setTimeout(()=>controller.abort(),16000);
  const {id,brief}=card;
  display();
  status('loading','Retrieving evidence for report '+id+'…');
  try{
    const archived=mode==='replay'?(await log(signal)).find(t=>t.id===id).model:null;
    const generate=manual?single(mode):archived?recorded(archived):scripted(brief,mode);
    const run=await collect({id,brief,load,signal,generate,onRead:async receipt=>{
      signal.throwIfAborted();
      if(archived&&!same(receipt,archived.receipts[history.length]))throw new Error('Changed evidence.');
      const parallel=archived?.rounds.some(round=>round.calls.slice(1).some(c=>c.name==='website_'+receipt.name));
      history.push({...receipt,source:manual?'manual':mode,parallel});
      observed[receipt.name]=receipt.value;
      display();
      status('loading','Read '+sources[receipt.name]+'. Checking the evidence…');
      if(!manual)await new Promise(done=>setTimeout(done,240));
    }});
    signal.throwIfAborted();
    if(run.error||(archived&&(!same(archived.rounds,run.rounds)||!same(archived.result,run.result)||archived.answer!==run.answer)))
      throw new Error('Unconfirmed trace.');
    trace.push({strategy:manual?'manual':mode,calls:run.rounds.flatMap(r=>r.calls),...(archived?{recordedRounds:archived.rounds,answer:archived.answer}:{})});
    if(archived)suggestion='Qwen said '+run.answer+(run.result.status==='open'?
      (run.answer==='READY'?' · Rejected, missing ':' · Stopped before reading ')+run.result.missing.map(k=>sources[k]).join(', '):' · Recorded choice');
    if(manual&&suggestion&&!suggestion.includes('Before your read'))suggestion='Before your read · '+suggestion;
    status(manual?'manual':archived?'replayed':mode,
      manual?'Manual read · independent check updated.':archived?'Recorded Qwen choices · fresh evidence reads · no new inference.':
      (mode==='branch'?'Simple branch':'Check all')+' · deterministic reads · independent check updated.');
  }catch{
    if(controller!==active)return;
    clear();
    status('error','Evidence or recording could not be verified. Returned to the original report.');
  }finally{
    clearTimeout(timed);
    if(controller===active)active=null;
    if(!active)display();
  }
}
$('compare').ontoggle=async()=>{
  if(!$('compare').open||$('cards').children.length)return;
  try{
    for(const t of await log()){
      const row=document.createElement('tr');
      const link=text('a',t.id+' ↗');link.href='?case='+t.id;
      const head=document.createElement('th');head.append(link);row.append(head);
      for(const arm of ['full','branch','model']){
        const r=t[arm];row.append(text('td',code(r.result)+' · '+r.reads));
      }
      row.append(text('td',t.model.answer),text('td',metrics(t.model,t.key).verified?'Yes':'Unresolved'));
      $('cards').append(row);
    }
  }catch{status('error','Study log unavailable. Manual checks remain available.');}
};
try{
  reports=await read('./reports.json');
  for(const {id,brief} of reports){
    review(brief);
    $('case').add(new Option(id+' · '+briefTitle(brief),id));
  }
  const selected=new URL(location.href).searchParams.get('case');
  if(reports.some(c=>String(c.id)===selected))$('case').value=selected;
  $('case').disabled=$('reset').disabled=false;
  $('case').onchange=$('reset').onclick=reset;
  $('stop').onclick=()=>{reset();status('cancelled','Stopped. Returned to the original report.');};
  for(const k of [...names,'replay','branch','full'])$(k).onclick=()=>start(k);
  reset();
}catch{status('error','Reports unavailable. Reload to retry.');}

// Loading this comparison is optional. No study labels are sent to the agent.
$('notes').ontoggle=async()=>{
  if(!$('notes').open||!$('note-case').disabled)return;
  try{
    const {tally,arms}=await import('./notes.mjs');
    const {trials}=await read('../data/inquiry-notes.json');
    const sums=tally(trials);
    const titles={keyword:'Keywords',model:'Qwen3-4B',full:'Check all'};
    const line=(id,k,values)=>{
      const tr=document.createElement('tr');
      tr.append(text('th',titles[k]),...values.map(v=>text('td',v)));
      $(id).append(tr);
    };
    const pick=()=>{
      const t=trials[Number($('note-case').value)];
      $('note-text').textContent='“'+t.note+'”';
      $('note-key').textContent='Human label · '+(t.expected===null?'Ask for clarification':t.expected.length?t.expected.map(n=>labels[n]).join(' + '):'Use cached records');
      $('note-routes').replaceChildren();
      for(const k of arms){
        const {answer,run,score}=t[k];
        line('note-routes',k,[run.receipts.map(r=>labels[r.name]).join(' + ')||'None',run.error||answer,score.result]);
      }
    };
    $('note-scores').replaceChildren();
    $('note-case').replaceChildren();
    for(const k of arms){
      const s=sums[k];
      line('note-scores',k,[s.success+'/24',s.minimal+'/24',s.reads,(4-s.missedAsk)+'/4',s.wrongStop]);
    }
    trials.forEach((_,i)=>$('note-case').add(new Option('Note '+(i+1),i)));
    $('note-case').value='3';
    $('note-case').onchange=pick;
    $('note-case').disabled=false;
    pick();
  }catch{$('note-key').textContent='Archived handover results unavailable.';}
};

if(location.hash==='#notes')$('notes').open=true;
