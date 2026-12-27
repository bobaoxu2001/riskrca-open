import {plan,analyze,score} from './tasks.mjs';
const el=document.getElementById('content');
const local=location.origin==='http://127.0.0.1:8848';
const seed=crypto.getRandomValues(new Uint8Array(1))[0]%16;
const sequence=plan(seed),answers=[];
const sign=v=>(v>0?'+':'')+v.toFixed(2);
const format=w=>w.rejected+' / '+w.n+' ('+w.rate.toFixed(1)+'%)';
el.innerHTML=`<p class="eyebrow">6 short cases · About 3 minutes</p>
<h1>Which change deserves a closer look?</h1>
<p>Imagine reviewing two groups of ads. For each case, choose one answer. You’ll see a counts table every time, with extra RiskRCA evidence on three cases.</p>
<div class="panel"><h2>Reading the numbers</h2>
<p>Each cell shows rejected ads divided by classified ads. Unknown outcomes are extra. Going from 4% to 9% is a rise of five percentage points (pp).</p>
<p>Keep this tab open. Time starts when each question appears. You’ll see your results at the end. You can stop by closing the tab.</p></div>
<p class="fine">Synthetic data only. No name or email. Scores, choices and elapsed time stay in this tab until you explicitly save a result. ${local?'This run is for the project author. Saving allows the anonymous summary to be used as an author pilot in the submission.':'You can download a copy and choose whether to share it with the researcher for an aggregate report.'}</p>
<button class="primary" id="start">Start review →</button>`;
document.getElementById('start').onclick=question;
function question(){
  const {task,assisted}=sequence[answers.length];
  const d=analyze(task);
  const row=s=>`<tr><td>${s.name}</td><td>${format(s.baseline)}</td><td>${format(s.current)}</td></tr>`;
  const hint=task.type===0?`Mix ${sign(d.mix)} pp · Within groups ${sign(d.within)} pp`:
   task.type===1?d.segmentReview.items.map(s=>s.name+' '+sign(s.delta)+' pp').join(' · '):
   `Possible change from ${sign(d.bounds[0])} to ${sign(d.bounds[1])} pp`;
  el.innerHTML=`<div class="status"><span>${answers.length+1} / 6</span><span class="tag">${assisted?'Table + RiskRCA':'Table only'}</span></div>
    <h1>${task.prompt}</h1><div class="panel"><table><thead><tr><th>Group</th><th>Prior</th><th>Current</th></tr></thead>
    <tbody>${d.segments.map(row).join('')}${row({...d,name:'Total'})}</tbody></table>
    <p class="fine">Rejected / classified · ${task.type===2?'Additional unknowns: '+d.baseline.unknown+' prior, '+d.current.unknown+' current.':'All outcomes classified.'}</p></div>
    ${assisted?'<'+'aside><small>RiskRCA · computed from this table</small><b>'+hint+'</b></aside>':''}
    <form><fieldset aria-label="Choose an answer">${task.options.map((o,i)=>`<label><input type="radio" name="choice" required value="${i}">${o}</label>`).join('')}</fieldset>
    <button class="primary" disabled>${answers.length===5?'See results':'Next case →'}</button></form>`;
  window.scrollTo({top:0,behavior:'instant'});
  const form=el.querySelector('form'),submit=form.querySelector('button');
  form.onchange=()=>submit.disabled=false;
  const start=performance.now();
  form.onsubmit=e=>{
    e.preventDefault();
    if(!form.isConnected||submit.disabled)return;
    submit.disabled=true;
    answers.push({choice:Number(new FormData(form).get('choice')),ms:Math.round(performance.now()-start)});
    if(answers.length===6)finish();else question();
  };
}
function finish(){
  const result={schema:'riskrca.pilot.v1',seed,answers};
  const {summary,trials}=score(result);
  el.innerHTML=`<p class="eyebrow">Complete · 6 cases</p><h1>Your review results</h1>
    <div class="panel"><table><thead><tr><th>View</th><th>Correct</th><th>Total time · 3 cases</th></tr></thead><tbody>
    ${summary.map(s=>`<tr><td>${s.assisted?'Table + RiskRCA':'Table only'}</td><td>${s.correct} / 3</td><td>${(s.elapsedMs/1000).toFixed(1)} s</td></tr>`).join('')}</tbody></table></div>
    <p>Time includes any interruptions. One short session cannot establish whether the tool improves performance. Reading speed, prior knowledge and question order all matter.</p>
    <button id="save" class="primary">${local?'Save author pilot on this Mac':'Download my anonymous result'}</button><p id="status" role="status"></p>
    <details><summary>Review answers</summary>${trials.map((t,i)=>`<p>${i+1}. ${t.correct?'Correct':'Incorrect'} · ${sequence[i].task.options[sequence[i].task.correct]}</p>`).join('')}</details>`;
  window.scrollTo({top:0,behavior:'instant'});
  document.getElementById('save').onclick=async e=>{
    const b=e.currentTarget; b.disabled=true;
    const text=JSON.stringify(result,null,2);
    if(local)try{
      const r=await fetch('/author-pilot',{method:'POST',headers:{'Content-Type':'application/json'},body:text});
      if(!r.ok)throw Error();
      document.getElementById('status').textContent='Saved on this Mac. You can return to the chat.';
      return;
    }catch{document.getElementById('status').textContent='Saving a local copy in Downloads instead.';}
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    a.download='RiskRCA-study-'+crypto.randomUUID().slice(0,8)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    b.disabled=false;
  };
}
