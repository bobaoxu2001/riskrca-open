import {readReport} from '../exchange/peer.mjs';
import {scenarios,trio,verifyReceipts} from './check.mjs';
import {preview} from './example.mjs';
const $=id=>document.getElementById(id);
const tag=(n,t,c)=>{const e=document.createElement(n);if(t!=null)e.textContent=t;if(c)e.className=c;return e};
const number=x=>x.toLocaleString('en-US',{maximumFractionDigits:3});
const signed=x=>(x>0?'+':'')+number(x);
const name=i=>'ABC'[i];
const assignment=p=>p.claim.targets.map(i=>'Queue '+i).join(' → ');
const fmt=x=>number(100*x.rejected/x.n)+'%';
let order=scenarios.slice(),pass,chosen=-1,current=null,live=false;
function update(){
  const busy=!!current;
  $('connect').disabled=busy||!$('sample').validity.valid;
  $('sample').disabled=$('random').disabled=busy;
  $('cancel').hidden=!busy;
}
function reset(){
  current?.abort();current=null;pass=null;chosen=-1;live=false;
  $('review').hidden=true;$('receipts').hidden=true;$('receipts').open=false;
  for(const id of ['proof','table','cards'])$(id).replaceChildren();
  $('origin').textContent='One-time permission';
  $('status').textContent=$('sample').validity.valid?'Allow three read-only requests to riskrca-publisher.vercel.app. Only the sample and scenarios are sent.':'Choose a whole number from 1 to 9,999.';
  update();
}
function draw(reveal=false){
  const q=pass.rows[0].check.queues;
  const table=tag('table'),head=table.createTHead().insertRow();
  for(const field of ['Late replies','Before','Now','Extra late','Rate change'])head.append(tag('th',field));
  const body=table.createTBody();
  pass.rows[0].packet.rows.forEach((row,i)=>{
    const tr=body.insertRow(),group=tag('th',row.name);group.scope='row';tr.append(group);
    for(const t of ['baseline','current']){
      const cell=tr.insertCell();
      cell.append(tag('b',fmt(row[t])),tag('small',number(row[t].rejected)+' / '+number(row[t].n)));
    }
    tr.insertCell().append(tag('b',signed(q[i].lateChange)));
    const x=row.current.rejected/row.current.n-row.baseline.rejected/row.baseline.n;
    const meter=tag('meter');meter.min=0;meter.max=12;meter.value=100*x;meter.setAttribute('aria-label',row.name+' rate rise');
    const cell=tr.insertCell();
    cell.append(meter,tag('b',signed(x*100)+' pp'));if(reveal&&q[i].status==='REVIEW')cell.className='highlight';
  });
  $('table').replaceChildren(table);
  $('question').textContent=reveal?'One match. Two reasons to stop.':'Which one would you accept?';
  $('note').textContent=reveal?'Recomputed locally from the same counts':'All three reports agree with their own flags.';
  $('cards').replaceChildren();
  const correct=assignment(pass.rows[pass.winner].check.correction);
  pass.rows.forEach(({packet,type,check},i)=>{
    const el=tag('article',null,reveal?type:'');
    const top=tag('div',null,'top');top.append(tag('strong','Report '+name(i)),tag('span',packet.threshold+' pp rule'));
    const labels=packet.claim.statuses.map((s,j)=>s==='REVIEW'?j+1:null).filter(Boolean);
    el.append(top,tag('h3',assignment(packet)),tag('p','Flagged '+(labels.length===2?'both queues':'Queue '+labels[0])+'  ·  Total '+signed(packet.claim.delta)+' pp'));
    if(reveal){
      const label={accept:'Accept',return:'Return for correction',policy:'Resolve policy conflict'}[type];
      el.append(tag('strong',label,'verdict'),tag('p',{
        accept:'Only '+correct+' clears the 4 pp cutoff and the uncertainty check.',
        return:'Workload points to '+assignment(packet)+'. The rate rule requires '+correct+'.',
        policy:'Both qualify at 3 pp. Confirm the different rule before using our 4 pp result.'
      }[type]));
      if(live){
        const link=tag('a','Inspect in detail →');link.href='../exchange/?sample='+$('sample').valueAsNumber+'&mode='+order[i];el.append(link);
      }
    }else{
      const button=tag('button','Choose '+name(i));button.onclick=()=>{chosen=i;draw(true);$('question').focus({preventScroll:true})};el.append(button);
    }
    $('cards').append(el);
  });
  $('summary').textContent=reveal?((chosen<0?'':chosen===pass.winner?'Correct. ':'You picked '+name(chosen)+'. ')+'Report '+name(pass.winner)+' matches your policy. Review '+correct+'. No tickets moved.'):'Make a prediction or skip straight to the checks.';
  $('reveal').hidden=reveal;$('again').hidden=!reveal;$('review').hidden=false;
}
function shuffle(){
  reset();
  const values=crypto.getRandomValues(new Uint32Array(3));
  $('sample').value=1+values[0]%9999;
  order=scenarios.slice();for(let i=2;i>0;i--){const j=values[i]%(i+1);[order[i],order[j]]=[order[j],order[i]]}
  reset();$('connect').focus();
}
$('sample').oninput=()=>{order=scenarios.slice();reset()};
$('random').onclick=$('again').onclick=shuffle;
$('reveal').onclick=()=>{draw(true);$('question').focus({preventScroll:true})};
$('cancel').onclick=()=>{reset();$('status').textContent='Stopped. No partial batch was used.'};
$('connect').onclick=async()=>{
  if(current||!$('sample').validity.valid)return;
  reset();const controller=new AbortController();current=controller;update();
  const sample=$('sample').valueAsNumber;
  $('origin').textContent='Reading report '+sample;
  $('status').textContent='Discovering Dispatch and requesting three read-only receipts…';
  try{
    const records=await Promise.all(order.map(mode=>readReport({sample,mode,signal:controller.signal,consent:true})));
    if(current!==controller)return;
    pass=verifyReceipts(records,sample,order);live=true;draw();
    $('origin').textContent='Live · Sample '+sample+' · 3 receipts';
    $('status').textContent='riskrca-publisher.vercel.app  /  website_fetch_report  /  read only';
    $('receipts').hidden=false;
    records.forEach((r,i)=>{
      const d=tag('details'),s=tag('summary','Report '+name(i)+' · '+r.tool+' · '+r.requestId);
      s.id='expand-'+i;d.append(s,tag('pre',JSON.stringify(r,null,2)));$('proof').append(d);
    });
  }catch(error){
    if(current!==controller)return;
    reset();$('origin').textContent='Could not verify this batch';
    $('status').textContent='No decision was made. Retry all three reads or reload the local preview.';
  }finally{if(current===controller){current=null;update()}}
};
window.addEventListener('pagehide',()=>{if(current)reset()});
$('sample').value='17';pass=trio(preview);draw();update();
