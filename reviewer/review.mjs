import { runPeer, PEER_ORIGIN } from './peer.mjs';
import { mountLocal } from './local.mjs';
import { verify } from './verify.mjs';

const $ = id => document.getElementById(id);
const label = {risk_lead:'Risk lead', verifier:'Evidence verifier', attribution:'Attribution analyst', strategist:'Strategy reviewer'};
const fmt = n => String(Number(n.toFixed(2)));
const pct = n => fmt(n) + '%';
const pp = n => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n)) + ' pp';
const descriptions = {
  mix:'A spike in ad rejections can look like a policy problem. Check the explanation by rebuilding the numbers on a second site.',
  drift:'Ad traffic stayed in the same proportions. Did rejection rates change inside the groups? Check both rates against the counts.',
  partial:'The France sample has missing pages and 11 unknown outcomes. Check why the agents withheld an explanation.',
  offset:'The overall rate stayed at 15%. Check whether two equally sized groups moved in opposite directions.',
  public:'In two NYC boroughs, more heat and hot water complaints lacked a recorded same-day closure. Check whether request mix or changes within boroughs account for the rise in that share.',
};
const cases = $('case'), threshold = $('threshold');
for (let i=0; i<=20; i++) threshold.add(new Option(i/2 + ' pp', i/2));
let abort, record, activeHash;

function selectThreshold(raw){
  threshold.querySelector('[data-exact]')?.remove();
  // Do not coerce an empty, hexadecimal, ambiguous or underflowing value to zero.
  const numeric = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw);
  const t = numeric ? Number(raw) : NaN;
  if(!Number.isFinite(t) || t>10 || (t===0 && /[1-9]/.test(raw.split(/e/i)[0]))){
    threshold.value='';
    return;
  }
  const options=[...threshold.options];
  if(!options.some(o=>o.value===String(t))){
    const exact=new Option(t+' pp',String(t));
    exact.dataset.exact='';
    threshold.add(exact,options.find(o=>Number(o.value)>t)??null);
  }
  threshold.value=String(t);
}

const localMode=hash=>hash==='#local'||hash==='#assignment';
function canConnect(){
  return activeHash===location.hash && !localMode(activeHash) &&
    Object.hasOwn(descriptions,cases.value) && threshold.value!=='';
}

function describeSelection(){
  $('case-description').textContent=descriptions[cases.value] ||
    'Choose a published case to check its counts, decision and recommended action.';
  const partial=cases.value==='partial';
  $('read-description').textContent=partial?'Request counts and three receipts. Attribution is withheld.':
    'Request public counts and the four agents’ tool receipts.';
  $('math-description').textContent=partial?'Check the known outcomes, exclusions and decision to stop.':
    'Try a wrong explanation that still adds up to the right total.';
  for(const field of [cases,threshold]) field.setAttribute('aria-invalid',String(field.value===''));
  const issue=!cases.value?'Choose a valid public case. ':'';
  status((issue+(!threshold.value?'Choose a valid threshold from 0 to 10 pp.':'')).trim());
  $('status').classList.toggle('invalid',!canConnect());
  $('public-link').href=activeHash || '#cases';
  busy(false);
}
function status(message=''){
  $('status').hidden = !message;
  $('status').textContent = message;
}
function busy(running){
  cases.disabled=threshold.disabled=running;
  $('connect').disabled=running || !canConnect();
  $('cancel').hidden = !running;
  $('connect').hidden = running;
}
function reset(){
  record = null;
  document.body.classList.remove('result');
  $('outcome').hidden = true;
  $('outcome').removeAttribute('data-state');
  for(const id of ['receipts','checks','analysis','verdict','signal']) $(id).replaceChildren();
  status();
}
for(const field of [cases,threshold]) field.onchange=()=>{
  reset();
  activeHash='#'+new URLSearchParams({case:cases.value,threshold:threshold.value});
  history.replaceState(null,'',activeHash);
  describeSelection();
};
$('cancel').onclick=()=>abort?.abort();
$('consent').onsubmit=async e=>{
  e.preventDefault();
  if(abort || !canConnect())return;
  reset();
  busy(true);
  const id=cases.value, t=Number(threshold.value);
  const controller=new AbortController();
  abort=controller;
  status('Reading the RiskRCA network and checking its public tools…');
  $('status').scrollIntoView({block:'nearest'});
  let count=0;
  try{
    const peer=await runPeer({id,threshold:t,signal:controller.signal,
      consent:scope=>scope.origin===PEER_ORIGIN && scope.network==='riskrca' && scope.id===id && scope.threshold===t,
      onStep:step=>{ if(abort===controller && !controller.signal.aborted) status(`${++count} · ${label[step.agent]} returned a public receipt.${step.agent==='strategist'?' Recomputing…':''}`); }});
    controller.signal.throwIfAborted();
    const review=verify(peer.steps,{id,threshold:t});
    record={schema:'riskrca.second-look.v1',checkedAt:new Date().toISOString(),peer,review,experiment:null,production_action_authorized:false};
    status();
    render(peer,review);
  }catch(error){
    if(abort!==controller)return;
    reset();
    status(controller.signal.aborted?'Review cancelled. No result saved.':
      error.name==='TimeoutError'?'The public tools took too long. Try connecting again.':
      'Could not verify this run. Check connectivity and whether your browser allows the read-only RiskRCA frame. Retry to start a fresh review.');
  }finally{
    if(abort===controller){ abort=null; busy(false); }
  }
};
function detail(parent,title,copy,pass,tool){
  const box=document.createElement('details');
  const head=document.createElement('summary');
  const note=document.createElement(tool?'pre':'p');
  if(tool) box.dataset.tool=tool;
  else box.className=pass?'pass':'fail';
  head.textContent=title;
  note.textContent=copy;
  box.append(head,note);
  $(parent).append(box);
}
// A rounded label must stay on the same side of the threshold as the
// independent computation, even for exact thresholds received in a link.
function changeAt(value,limit){
  const side=n=>Math.sign(Math.abs(n)-limit);
  for(let precision=2;precision<=12;precision++){
    const shown=Number(value.toFixed(precision));
    if(side(value)===side(shown)&&Math.sign(value)===Math.sign(shown))
      return (shown>0?'+':'')+shown+' pp';
  }
  return (value>0?'+':'')+value+' pp';
}
function maskedTitle(c,limit){
  const groups=c.screen.filter(g=>g.flagged).map(g=>g.name+' ('+changeAt(g.delta,limit)+')');
  return 'Overall '+changeAt(c.delta,limit)+' falls below '+limit+' pp. Review '+groups.join(' and ')+'.';
}
function render(peer,review){
  const {peerOK:ok,checks,computed:c}=review;
  document.body.classList.add('result');
  const out=$('outcome');
  out.hidden=false;
  $('signal').textContent=ok?'Cross-site check passed · '+peer.steps.length+' receipts':'Cross-site check failed';
  $('verdict').textContent=!ok?'The evidence disagrees.':!c.complete?'The data stop short of an answer.':
    peer.id==='offset'?'A flat total hides two opposing shifts.':
    c.masked?maskedTitle(c,peer.threshold):
    peer.id==='public' && c.material?'The share without a recorded same-day closure rose in both boroughs.':
    !c.material?'The change falls below the alert threshold.':c.verdict==='MIX_SHIFT'?'Traffic mix explains the rise.':'Rates rose within both groups.';
  $('quality').textContent=`Consistency checks · ${checks.filter(x=>x.pass).length}/${checks.length}`;
  for(const x of checks)detail('checks',x.label+' · '+(x.pass?'Pass':'Fail'),x.detail,x.pass);
  $('receiptTitle').textContent=`Public tool receipts · ${peer.steps.length}`;
  for(const [i,s] of peer.steps.entries())
    detail('receipts',`0${i+1} / ${label[s.agent]}`,JSON.stringify(s.receipt,null,2),true,s.tool);
  if(ok){
    if(c.complete) full(c);
    else held(c,peer.steps[0].result);
  }
  out.dataset.state=ok?'verified':'failed';
  $('verdict').focus({preventScroll:true});
  if(matchMedia('(max-width:780px)').matches) out.scrollIntoView({block:'start'});
  else window.scrollTo(0,0);
}
function full(c){
  const id=record.peer.id;
  const nyc=id==='public', offset=id==='offset';
  const mixName=nyc?'Request mix':offset?'Group mix':'Traffic mix';
  const highlight=nyc?'NYC 311 · Heat and hot water complaints':offset?'Opposing shifts · Two equal groups':'Rebuilt from counts';
  const description=nyc?
    'Share of HPD complaints with no recorded same-day closure, Jan 13–19 vs Jan 20–26, 2025. One missing closure timestamp counts toward this metric.':
    offset?'Group A rose from 5% to 25%. Group B fell from 25% to 5%. Both pass the adjusted group check, even though the overall verdict is Monitor.':'';
  const explanation=offset?'Equal group sizes make the +20 and −20 pp changes cancel out.':
    'Averaging both paths gives <strong>'+pp(c.mix)+'</strong> from '+mixName.toLowerCase()+' and <strong>'+
      pp(c.within)+'</strong> from '+(nyc?'rates within boroughs. Figures are rounded separately.':'segment rates.');

  const path=(title,mid,first,second)=>`<div class="path"><h3>${title}</h3>
    <div class="trip"><b>${pct(c.baseline)}</b><small>${pp(first)}<i></i></small><b>${pct(mid)}</b><small>${pp(second)}<i></i></small><b>${pct(c.current)}</b></div></div>`;
  $('analysis').innerHTML=`<section class="math ${nyc?'compact':''}">
    <p class="kicker">${highlight}</p>
    <h2>Two paths to ${pp(c.delta)}</h2>
    ${description?'<p>'+description+'</p>':''}
    ${path('Change '+mixName.toLowerCase()+', then rates',c.atOldRates,c.atOldRates-c.baseline,c.current-c.atOldRates)}
    ${path('Change rates, then '+mixName.toLowerCase(),c.atOldWeights,c.atOldWeights-c.baseline,c.current-c.atOldWeights)}
    <p>${explanation}</p>
  </section>
  <section id="experiment" class="paper">
    <p class="kicker">Test an explanation</p>
    <h2 id="trial"></h2>
    <div id="comparison" aria-live="polite"></div>
    <div id="adjust" hidden><label for="allocation">Try another split · hold the total fixed</label>
      <input id="allocation" type="range" min="-2" max="10" step=".5"></div>
    <button type="button" class="primary" id="challenge"></button>
  </section>`;
  const button=$('challenge');
  const slide=$('allocation');
  // NYC's exact composition effect lies between grid points. Provide one
  // explicit stop at the computed split while keeping the ordinary half-pp grid.
  if(nyc) slide.step='0.125';
  const candidate=()=>nyc && +slide.value===0.125 ? c.mix : +slide.value;
  let demo=false;
  function show(){
    const observed=record.peer.steps[2].result;
    const proposed=demo ? {mix:candidate(),within:c.delta-candidate()} : {mix:observed.mix,within:observed.within};
    $('adjust').hidden=!demo;
    slide.setAttribute('aria-valuetext',pp(proposed.mix)+' from mix and '+pp(proposed.within)+' from rates');
    const {claim}=verify(record.peer.steps,{id:record.peer.id,threshold:record.peer.threshold,claim:proposed});
    record.experiment=demo?{kind:'local alternative attribution',claim}:null;
    const row=(name,x,y)=>`<tr><th scope="row">${name}</th><td>${pp(x)}</td><td class="${Math.abs(x-y)>1e-8?'mismatch':''}">${pp(y)}</td></tr>`;
    $('experiment').dataset.state=claim.pass?'matched':'rejected';
    $('trial').textContent=!demo?'Can the right total hide a mistake?':claim.pass?'Both contributions match.':'Right total. Wrong explanation.';
    const reason=claim.pass?'This split also matches both paths. The segment counts support each contribution.':
      nyc?'Claim rejected. Reweighting the two boroughs contributes '+pp(c.mix)+'. The remaining change comes from rates within boroughs.':
      c.mix===0?'Claim rejected. The group shares held steady, so mix contributes zero.':
      claim.within>=0?'Claim rejected. Both observed rates fell. Their contribution must be negative.':
      'Claim rejected. Both rates fell by exactly 1 pp. This split gives them a different contribution.';
    const prompt=offset?'Try two nonzero contributions that cancel each other out.':
      'Try assigning the entire increase to '+(c.mix===0?'traffic mix.':'rates within groups.');
    $('comparison').innerHTML=`<table><thead><tr><th>Factor</th><th>Rebuilt</th><th>${demo?'Test claim':'RiskRCA'}</th></tr></thead>
      <tbody>${row(mixName,c.mix,claim.mix)}
      ${row('Within groups',c.within,claim.within)}
      ${row('Total',c.delta,claim.mix+claim.within)}</tbody></table>
      <p>${demo?reason:'Both contributions agree. '+prompt}</p>`;
    button.textContent=demo?'Restore original explanation ↺':'Test a wrong explanation →';
  }
  button.onclick=()=>{
    demo=!demo;
    if(demo)slide.value=offset?2:c.mix===0?c.delta:0;
    show();
  };
  slide.oninput=show;
  show();
}
function held(c,result){
  const windowInfo=(label,w)=>`<div class="spread hold"><div><h3>${label}</h3><p>${w.rejected} / ${w.n} known · ${w.unknown} unknown</p></div><b>${pct(w.rate)}</b></div>`;
  $('analysis').innerHTML=`<section class="math"><p class="kicker">Selected sample · France</p><h2>${pp(c.delta)} among known outcomes</h2>
    ${windowInfo('Baseline',result.baseline)}${windowInfo('Current',result.current)}
    <p>The 95% interval spans ${pp(c.ci[0])} to ${pp(c.ci[1])}. This describes the classified sample only.</p></section>
    <section class="paper"><p class="kicker">Attribution withheld</p><h2>Why only three receipts?</h2>
    <p>Collection stopped before all pages were retrieved. Eleven outcomes in the selected sample remain unknown. Neither traffic mix nor changes within groups can be estimated.</p>
    <p>The lead skipped attribution and asked the strategy reviewer what to collect next. Finish collecting the pages and resolve missing outcomes before comparing windows.</p></section>`;
}
$('save').onclick=()=>{
  if(!record)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url;
  a.download='Second-Look-'+record.peer.id+'.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
};
// A fragment selects inputs only. Any in-flight read belongs to the old
// selection and must never populate or re-enable the new one.
const showLocal=mountLocal();
function navigate(){
  activeHash=location.hash;
  abort?.abort();
  abort=null;
  reset();
  const local=localMode(activeHash);
  showLocal(local,activeHash==='#assignment');
  if(local){
    busy(false);
    return;
  }
  const params=new URLSearchParams(activeHash.slice(1));
  const ids=params.getAll('case'), values=params.getAll('threshold');
  const requested=ids[0]??'mix';
  cases.value=ids.length<=1 && Object.hasOwn(descriptions,requested) ? requested : '';
  selectThreshold(values.length>1?'':values[0]??'2');
  describeSelection();
}
addEventListener('hashchange',navigate);
navigate();
