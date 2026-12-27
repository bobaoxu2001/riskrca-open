import {scenarios,checkRun,checkReport,replay} from './remote.mjs';
import {arms,totals} from './score.mjs';
import {decision} from './graph.mjs';

const $=id=>document.getElementById(id);
const put=(tag,text,style)=>{
  const e=document.createElement(tag);
  e.textContent=text;
  if(style)e.className=style;
  return e;
};
const pp=n=>(n>0?'+':'')+Number(n.toFixed(3))+' pp';
const row=(id,values)=>{
  const line=document.createElement('tr');
  values.forEach((value,i)=>line.append(put(i?'td':'th',value)));
  $(id).append(line);
  return line.children;
};
const state=(mode,text)=>{$('state').dataset.state=mode;$('state').textContent=text;};
const answer=run=>run.error?'Invalid · '+(run.answer||'empty'):run.answer;
const explain={
  proposal:'Queue 1 contributes more to the total but its rate rose only 3 pp. Queue 2 rose 11 pp and passes the adjusted interval test.',
  checked:'The proposed queue exceeds 4 pp and passes the adjusted interval test. Queue 2 rises only 3 pp.',
  sparse:'The aggregate check found too few tickets. The model stopped before the queue check. Collect more observations before assigning anyone.',
  policy:'The sender uses 3 pp. Queue 2 only meets that lower cutoff. Under our 4 pp policy, only Queue 1 qualifies.',
  rerank:'Both queues qualify. Queue 1 contributes 3.2 pp and comes first, even though Queue 2 has the larger rate change.',
  boundary:'Overall change is 3.995 pp, below 4. Queue 1 meets the cutoff exactly. Review it as a local alert.',
};
function show(run,trial,mode){
  const {report}=run;
  const {accepted,outcome,publisherOK}=checkRun(run,trial);
  const audit=checkReport(report,trial);
  const targets=audit.correction.claim.targets;
  const path=$('path');
  path.replaceChildren();
  const stage=(title,line,style)=>{
    const e=document.createElement('div');
    e.append(put('small',title),put('b',line,style));
    path.append(e);
  };
  for(const {tool,result} of run.steps){
    if(tool==='website_dispatch')stage('01 · Dispatch',result.proposal,publisherOK?'':'wrong');
    if(tool==='website_overall')stage('02 · Overall',result.sufficient?pp(result.changePP):'Too few tickets');
    if(tool==='website_queues')stage('03 · Queues',result.queues.filter(q=>q.adjustedFlag).map(q=>'Q'+q.queue).join(' + ')||'None');
  }
  stage('Qwen3-4B',answer(run),accepted?'':'wrong');
  stage('Rule check',outcome);
  $('verdict').textContent=outcome==='HOLD'?'Hold the assignment':targets.length?'Review Queue '+targets.join(', then Queue '):'No queue referral';
  $('why').textContent=explain[trial.mode];
  $('model').textContent=(publisherOK?'Publisher confirmed':'Publisher rejected')+'  ·  '+(accepted?'Model agreed':'Model answer rejected')+'  ·  Human review only';
  $('queues').replaceChildren();
  audit.queues.forEach(q=>row('queues',[q.index,pp(q.delta),pp(q.contribution),q.status]));
  $('policy').textContent='Sender threshold '+report.packet.threshold+' pp  ·  Receiver 4 pp  ·  Field check '+(audit.fieldOK?'passed':'failed');
  $('receipt').textContent=JSON.stringify({source:mode,receipt:report,
    recordedModel:{rounds:trial.run.rounds,elapsedMs:trial.run.elapsedMs,answer:run.answer,error:run.error},
    steps:run.steps,guard:outcome},null,2);
  $('result').hidden=false;
}
function scores(bench,logs){
  const {trials}=bench,summary=totals(trials);
  for(const [key,name] of Object.entries(arms)){
    const s=summary[key];
    row('metrics',[name,s.correct+'/'+trials.length,s.wrongQueue,s.missedQueue,s.unsafe,s.invalid,s.reads,
      (s.input+s.output).toLocaleString('en-US'),s.ms<100?s.ms.toFixed(1)+' ms':(s.ms/1000).toFixed(1)+' s']);
  }
  for(const t of trials){
    const answers=Object.keys(arms).map(key=>answer(t[key]));
    const cells=row('cards',[t.sample,t.mode,...answers,t.expected]);
    answers.forEach((a,i)=>{if(a!==t.expected)cells[i+2].className='wrong';});
  }
  for(const [i,trial] of logs[2].trials.entries()){
    row('history',[trial.sample,...logs.map(log=>{
      const run=log.trials[i].run;
      return run.report?answer(run):'No read · '+answer(run);
    }),trial.guard.outcome]);
  }
}
let runs,active;
const current=()=>runs.find(t=>t.sample===Number($('case').value));
function busy(isBusy){
  $('stop').hidden=!isBusy;
  $('connect').hidden=isBusy;
  $('replay').disabled=isBusy;
  $('decline').disabled=isBusy;
}
function clear(){
  active?.abort();
  active=undefined;
  busy(false);
  $('result').hidden=true;
  $('receipt').textContent='';
  $('path').replaceChildren();
}
function recorded(){
  clear();
  const trial=current();
  show(trial.run,trial,'recorded');
  state('recorded','Recorded Chrome run · public report '+trial.sample+' · no connection made for this selection');
}
async function start(live){
  clear();
  const controller=active=new AbortController();
  busy(true);
  const trial=current();
  const timeout=setTimeout(()=>controller.abort(),25000);
  state('loading',live?'Connecting to Dispatch for report '+trial.sample+'…':'Replaying local tools…');
  try{
    const run=await replay(trial.run,trial,{live,consent:live,signal:controller.signal});
    if(controller!==active)return;
    controller.signal.throwIfAborted();
    show(run,trial,live?'live':'replay');
    state(live?'live':'replay',live?'Live Dispatch receipt · report '+trial.sample+' · recorded model calls · checks recomputed':'Offline replay · recorded report and model calls · checks recomputed');
  }catch{
    if(controller===active)state('error','Check stopped. The source or evidence could not be confirmed. No recommendation issued.');
  }finally{
    clearTimeout(timeout);
    if(controller===active){busy(false);active=undefined;}
  }
}
const load=async name=>{
  const r=await fetch('../data/mission-'+name+'.json');
  if(!r.ok)throw new Error('Trial unavailable');
  return r.json();
};
try{
  const [bench,...logs]=await Promise.all(['bench','no-read','read-only','browser'].map(load));
  runs=logs[2].trials;
  scores(bench,logs);
  for(const s of scenarios)$('case').add(new Option(s.sample+' · '+s.title,s.sample));
  $('case').disabled=false;
  $('case').onchange=recorded;
  $('connect').onclick=()=>start(true);
  $('replay').onclick=()=>start(false);
  $('decline').onclick=()=>{clear();state('declined','Declined. No new request will be sent. You can still replay offline.');};
  $('stop').onclick=()=>{clear();state('cancelled','Check stopped. No recommendation issued.');};
  $('connect').disabled=false;
  recorded();
}catch{
  clear();
  $('case').disabled=$('connect').disabled=$('decline').disabled=$('replay').disabled=true;
  state('error','Local records unavailable. Reload to retry.');
}
