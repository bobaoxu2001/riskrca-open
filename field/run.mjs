import {cards} from './cards.mjs';
import {schema,limit,randomOrder,schedule,sourceURL,codePattern,readBoth,rateChange} from './protocol.mjs';
const $=id=>document.getElementById(id),int=id=>$(id).valueAsNumber;
const fmt=n=>n.toLocaleString('en-US');
let session,queue,cancel;
function screen(html){
  $('welcome').hidden=true;$('screen').hidden=false;$('screen').innerHTML=html;
  const heading=$('screen').querySelector('h1,h2');heading.tabIndex=-1;heading.focus({preventScroll:true});scrollTo(0,0);
}
$('exit').onclick=()=>{
  cancel?.();session=null;queue=null;$('exit').hidden=true;
  screen('<h1>Session discarded.</h1><p>No results were sent. Delete any copy you already downloaded.</p>');
};
$('begin').onsubmit=e=>{
  e.preventDefault();
  if(!$('consent').checked)return;
  const assigned=/^#[ABCD]$/.test(location.hash);
  const order=assigned?location.hash.slice(1):randomOrder();
  session={schema,order,assigned,consent:true,id:crypto.randomUUID(),rows:[]};
  queue=schedule(order);$('exit').hidden=false;next();
};
$('begin').querySelector('button').disabled=false;
function next(timedOut=false){
  const i=session.rows.length;
  if(i===6){
    screen('<div class="kicker">6 of 6 complete</div><h1>Thank you for your time.</h1>'+
      (timedOut?'<p>The last check reached the time limit.</p>':'')+
      '<article><h2>You control your results</h2><p>To share, download this JSON file and send only that file privately to the person who invited you. Do not post it online. You can also close this tab without sharing.</p>'+
      '<p>It includes a random session ID, order, task responses, elapsed time, timeouts, source clicks, import status, number of worksheet fields edited and any marked interruptions. No name, contact details, date or browsing history.</p>'+
      '<button id="download" class="primary">Download result ↓</button></article>');
    $('download').onclick=()=>{
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(session)],{type:'application/json'}));
      a.download='shift-'+session.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
    };
    return;
  }
  const item=queue[i],manual=item.arm==='manual';
  screen(`<div class="kicker">Check ${i+1} of 6 · Clock paused</div>
  <h1>${manual?'Manual review':'Assisted review'}</h1>
  ${timedOut?'<p class="tip">Time expired on the last check. It counts as unfinished.</p>':''}
  <div class="split"><article><h2>1 · Get both revisions</h2>
  <p>${manual?'Open Dispatch and Second Look in separate tabs. Bring the two recent ticket totals, days and policy back to the worksheet.':
    'Approve one read from each of Dispatch and Second Look to fill the worksheet. If either read fails, try the source links yourself.'}</p>
  <p>Enter both five-character record codes yourself. These are synthetic study codes. Never enter a personal code or password.</p></article>
  <article><h2>2 · Make the call</h2><p>Hold if the recent window has fewer than 28 days or the policy is not S4. Otherwise review the queue whose late rate rose at least 4 percentage points.</p>
  <p>The worksheet calculates changes. A rise from 8% to 13% is +5 points. Any qualifying rise in these examples passes the sample and uncertainty checks.</p></article></div>
  <p class="tip">Close old report tabs. Time starts on the next click. Loading, switching tabs and interruptions count. Choose “Could not verify” if evidence is unavailable.</p>
  <button class="primary" id="start">Start 2-minute check →</button>`);
  $('start').onclick=()=>task(item,i);
}
function task({id,arm},i){
  const manual=arm==='manual',card=cards[id],{late,counts}=card;
  const row={id,arm,opened:[],edited:[],read:manual?'manual':'not_started'};
  const number=(field,label,max)=>`<input type="number" id="${field}" min="1" max="${max}" step="1" aria-label="${label}" placeholder="–">`;
  const table=[0,1].map(k=>{
    const j=2*k;
    return `<tr><th scope="row">Q${k+1}</th><td>${fmt(late[j])} / ${fmt(counts[j])}</td>
    <td>${fmt(late[j+1])} / ${number('q'+(k+1),'Q'+(k+1)+' recent tickets',99999)}<small>Saved total ${fmt(counts[j+1])}</small></td>
    <td id="delta${k}">—</td></tr>`;
  }).join('');
  const source=(field,label)=>`<a id="${field}" href="${sourceURL(id,field)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;
  const choices=[['Q1','Review Q1'],['Q2','Review Q2'],['HOLD','Hold'],['UNKNOWN','Could not verify']].map(([value,label])=>
    `<label><input type="radio" name="decision" value="${value}" required>${label}</label>`).join('');
  screen(`<div class="bar"><b>Shift ${id} · ${arm}</b><span>Check ${i+1} / 6 &nbsp; · &nbsp; <b id="clock">120 s</b></span></div>
  <form id="answer"><div class="split"><article><h2>1 · Refresh both records</h2>
  <p class="small">${manual?'Open both tabs and transfer the current values below.':'Allow one read per source. Only the shift number goes to Dispatch and Second Look.'} Check shift ${id}, revision 2.</p>
  <div class="actions" id="links" ${manual?'':'hidden'}>${source('totals','Dispatch totals')}${source('rules','Second Look policy')}</div>
  ${manual?'':'<button id="sync" type="button" class="primary">Approve both reads</button> <button id="stop" type="button" hidden>Cancel reads</button>'}
  <div id="status" role="status"></div>
  <table><thead><tr><th>Queue</th><th>Prior</th><th>Recent</th><th>Change</th></tr></thead><tbody>${table}</tbody></table>
  <p class="small">Late replies / total tickets. Prior window · 28 days. Recheck the saved totals even if they look right.</p>
  <div id="fields"><label>Recent days ${number('days','Recent days',28)}</label><label>Policy<select id="policy"><option value="">Select</option><option>S3</option><option>S4</option></select></label></div></article>
  <article><h2>2 · Check both codes</h2><p class="small">Enter only the five-character codes from this shift.</p>
  <div id="codes"><label>Dispatch<input id="dc" class="code" maxlength="5" autocomplete="off" spellcheck="false"></label>
  <label>Second Look<input id="sc" class="code" maxlength="5" autocomplete="off" spellcheck="false"></label></div>
  <p class="tip"><b>Hold</b> unless you have 28 days and S4. Otherwise review the queue with a rise of at least 4 percentage points.</p>
  <fieldset><legend>Your decision</legend><div class="choices">${choices}</div></fieldset>
  <label class="small"><input type="checkbox" id="issue"> Technical issue or interruption</label>
  <div id="warning" role="alert"></div><button class="primary" id="send">Submit &amp; stop clock</button></article></div></form>`);
  const fields=['q1','q2','days','policy'];
  const change=()=>rateChange(card,int('q1'),int('q2')).forEach((d,j)=>$('delta'+j).textContent=d===null?'—':(d>0?'+':'')+d.toFixed(2)+' pp');
  for(const f of fields)$(f).oninput=()=>{if(!row.edited.includes(f))row.edited.push(f);change()};
  for(const f of ['totals','rules'])$(f).onclick=()=>{if(row.opened.length<100)row.opened.push(f)};
  let request,ended=false;
  const start=Date.now(),mono=performance.now();
  const duration=()=>Math.round(Math.max(1,Date.now()-start,performance.now()-mono));
  const timer=setInterval(()=>{
    const left=Math.ceil((limit-duration())/1000);
    if(left<=0)return finish(null);
    $('clock').textContent=left+' s';$('clock').classList.toggle('late',left<=20);
  },200);
  cancel=()=>{ended=true;clearInterval(timer);request?.abort();};
  if(!manual){
    for(const f of fields)$(f).disabled=true;
    $('stop').onclick=()=>request?.abort();
    $('sync').onclick=async event=>{
      if(!event.isTrusted||row.read!=='not_started'||ended)return;
      if(duration()>=limit)return finish(null);
      row.read='pending';$('sync').disabled=true;$('stop').hidden=false;
      $('status').textContent='Checking the two revisions…';
      request=new AbortController();
      try{
        const {totals:t,rules:r}=await readBoth(id,{consent:true,signal:AbortSignal.any([request.signal,AbortSignal.timeout(18000)])});
        if(ended)return;
        if(duration()>=limit)return finish(null);
        row.read='ok';
        for(const f of fields)$(f).value=t[f]??r[f];
        change();
        $('status').innerHTML='Revision 2 · Dispatch <strong>'+t.code+'</strong> · Second Look <strong>'+r.code+'</strong>';
      }catch(error){
        if(ended)return;
        row.read=request.signal.aborted?'cancelled':error.name==='TimeoutError'?'timeout':'failed';
        request.abort();
        $('status').textContent='No import accepted. Use both links above or choose “Could not verify”.';
        $('links').hidden=false;for(const f of fields)$(f).disabled=false;
      }finally{if(!ended){$('stop').hidden=true;$('sync').hidden=true}}
    };
  }
  function finish(answer){
    if(ended)return;
    const ms=duration(),timeout=ms>=limit||!answer;
    if(row.read==='pending')row.read=timeout?'timeout':'cancelled';
    cancel();cancel=null;
    session.rows.push({...row,ms:timeout?limit:ms,timeout,issue:$('issue').checked,answer:timeout?null:answer});
    next(timeout);
  }
  $('answer').onsubmit=e=>{
    e.preventDefault();
    const decision=$('answer').elements.decision.value;
    if(decision==='UNKNOWN')return finish({decision});
    const dc=$('dc').value.trim().toUpperCase(),sc=$('sc').value.trim().toUpperCase();
    if(!codePattern.test(dc)||!codePattern.test(sc)){
      $('warning').textContent='Use both five-character record codes. They contain no I, O, 0 or 1.';return;
    }
    const q1=int('q1'),q2=int('q2'),days=int('days'),policy=$('policy').value;
    if(!policy||!Number.isInteger(days)||rateChange(card,q1,q2).includes(null)){
      $('warning').textContent='Complete both totals, the number of days and the policy first.';return;
    }
    finish({decision,q1,q2,days,policy,dc,sc});
  };
}
