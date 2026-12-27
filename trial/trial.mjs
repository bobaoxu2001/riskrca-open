import {schema,choices,reference,plan,score} from './design.mjs';
const $=id=>document.getElementById(id);
const main=$('task');
const queue=n=>n?'Queue '+n:'Neither';
function refresh(){
 window.scrollTo({top:0,behavior:'instant'});
 main.querySelector('h1').focus({preventScroll:true});
}
const session=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
const seed=()=>{let n;do n=crypto.getRandomValues(new Uint16Array(1))[0];while(n>=65280);return n%320};
const data={schema,session,seed:seed(),answers:[],role:'unspecified'};
const reports=plan(data.seed);
$('begin').onclick=()=>{data.role=$('role').value;show()};
function show(){
 const index=data.answers.length;
 if(index===reports.length){finish();return}
 const {card,assisted}=reports[index],r=reference(card);
 const cell=v=>v?(v.rejected/100)+'%':'Missing';
 const rows=card.rows.map(([a,b],i)=>`<tr><td>Queue ${i+1}</td><td>${cell(a)}</td><td>${cell(b)}</td></tr>`).join('');
 const change=n=>n==null?'Missing':(n>0?'+':'')+n+' pp';
 main.innerHTML=`<div class="label">Report ${index+1} / 10 · Late reply rates</div>
 <progress max="10" value="${index+1}" aria-label="Current report number"></progress>
 <h1 tabindex="-1">Would you accept this report?</h1>
 <p>Flag a rise of at least <b>4 percentage points</b>. Hold if any rate is missing. Return if either the flag or assignment is wrong.</p>
 <section class="card"><h2>10,000 tickets per queue each period</h2>
 <table><thead><tr><th>Team</th><th>Before</th><th>Now</th></tr></thead><tbody>${rows}</tbody></table>
 <div class="report">Flagged &nbsp;<b>${queue(card.flag)}</b> &nbsp; · &nbsp; Assigned &nbsp;<b>${queue(card.target)}</b></div>
 <div class="report">Field check &nbsp; <b>${card.flag===card.target?'The two fields agree':'The fields conflict'}</b></div>
 ${assisted?`<div class="hint">Rate check &nbsp; Queue 1 <b>${change(r.changes[0])}</b> &nbsp; · &nbsp; Queue 2 <b>${change(r.changes[1])}</b></div>`:''}</section>
 <form><fieldset><legend>Your decision</legend>${choices.map((label,i)=>`<label><input type="radio" name="response" required value="${i}">${label}</label>`).join('')}</fieldset>
 <button class="primary" id="submit" type="submit" disabled>${index===9?'See results':'Next report →'}</button></form>`;
 const form=main.querySelector('form'),submit=$('submit');
 form.onchange=()=>submit.disabled=false;
 refresh();const start=performance.now();
 form.onsubmit=e=>{
  e.preventDefault();
  if(!form.isConnected||submit.disabled)return;
  submit.disabled=true;
  data.answers.push({choice:Number(form.elements.response.value),ms:Math.round(performance.now()-start)});
  show();
 };
}
function finish(){
 const results=score(data);
 main.innerHTML=`<div class="label">10 of 10 · Complete</div><h1 tabindex="-1">Thank you for reviewing.</h1>
 <div class="card"><h2>Your results</h2><table><thead><tr><th>Checks shown</th><th>Correct</th><th>Time</th></tr></thead>
 <tbody>${[false,true].map(flag=>{
 const rows=results.filter(r=>r.assisted===flag);
 return `<tr><td>${flag?'Fields + rates':'Fields'}</td><td>${rows.filter(r=>r.correct).length} / 5</td><td>${(rows.reduce((a,b)=>a+b.ms,0)/1000).toFixed(1)}s</td></tr>`;
 }).join('')}</tbody></table></div>
 <p>Every report showed whether its labels agreed. Five also showed changes recomputed from rates. One session cannot establish whether the extra check helps.</p>
 <p>Sharing is optional. The file contains a random session ID, case order code, field of work if provided, choices and time taken. If you agree to aggregate reporting, send the downloaded file privately to your study organizer.</p>
 <button class="primary" id="download">Download anonymous result</button>
 <p id="status" role="status" class="small">Nothing has been sent.</p>`;
 refresh();
 $('download').onclick=()=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
  a.download='RiskRCA-routing-'+data.session.slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2500);
  $('status').textContent='Check your Downloads folder. No results were sent by this page.';
 };
}
