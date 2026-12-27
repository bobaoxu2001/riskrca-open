import { surface, metric } from './review.mjs';
import { investigate, cases } from './evidence.mjs';
import { icon, escape as esc, fmt, signed, number, draw } from './charts.mjs';

import { brief } from './brief.mjs';
import { readCounts } from './import-counts.mjs';

const $=id=>document.getElementById(id);
const set=(id,text)=>$(id).textContent=text;
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));
const shared=cases.map(c=>c.id);
let data, view='mix', revision=0, steps=[], report=null, running=false, decision=null, customRows;
const roles=[
  ['risk_lead','Risk lead','search','Compare the two windows and measure the change.'],
  ['verifier','Evidence verifier','verify','Check coverage, sample size and uncertainty.'],
  ['attribution','Attribution analyst','split','Separate traffic mix from changes in segment rates.'],
  ['strategist','Strategy reviewer','compass','Recommend a next step for human review.']
];
const show=(title,html,wide=false)=>{
  set('dialogTitle',title);
  $('body').innerHTML=html;
  $('modal').classList.toggle('wide',wide);
  if(!$('modal').open)$('modal').showModal();
  $('modal').scrollTop=0;
};
const close=()=>$('modal').close();
$('close').onclick=close;
$('modal').addEventListener('click',e=>{
  if(e.target!==$('modal'))return;
  const r=e.target.getBoundingClientRect();
  if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)close();
});
const pct=v=>fmt(v)+'%';
const counts=w=>number(w.rejected)+' / '+number(w.n);
const passCount=d=>d.checks.filter(c=>c.pass).length;
const interval=d=>d.ci.map(v=>signed(v)).join(' to ')+' pp';
function explain(agent,result) {
  const d=result;
  if(agent==='risk_lead')return `${pct(d.baseline.rate)} to ${pct(d.current.rate)}. Net change of ${signed(d.delta,d.threshold)} pp.`;
  if(agent==='verifier')return !d.complete?(d.coverage==='unverified'?'Source coverage not confirmed.':'Collection incomplete. Attribution blocked.'):`${passCount(d)}/5 checks passed. 95% interval of ${interval(d)}.`;
  if(agent==='attribution')return d.complete?`Mix ${signed(d.mix)} pp. Within segments ${signed(d.within)} pp.`:'Attribution withheld until coverage is confirmed.';
  return d.action;
}
function traceModal(selected){
  const entries=steps.filter(s=>!selected||s.agent===selected);
  show('Agent trace',`<p>These results came from the browser runtime using a local rule-based policy. No model request was sent.</p>${entries.map(s=>`<h3>${esc(s.agent)}</h3><p class="toolname">${esc(s.tool)}</p><pre>${esc(JSON.stringify(s.result,null,2))}</pre>`).join('')}`);
}
function timeline(){
  const local=data.id==='custom';
  $('timeline').innerHTML=roles.map(([agent,title,glyph,prompt],i)=>{
    const step=steps.find(s=>s.agent===agent);
    const skipped=i===2&&!data.complete&&steps.some(s=>s.agent==='verifier');
    const detail=local?explain(agent,data):step?explain(agent,step.result):skipped?'Skipped because coverage is incomplete.':i===2&&data.id==='public'?'Separate the borough mix from rate changes in each borough.':prompt;
    return `<article class="step ${step?'done':skipped?'skipped':''}">
      <div class="glyph">${icon(step?'check':skipped?'info':glyph)}</div>
      <div><header><h3>${local?['Comparison','Verification','Breakdown','Recommendation'][i]:title}</h3>
      ${step?`<button data-trace="${agent}">Tool result ${icon('up')}</button>`:''}</header><p>${esc(detail)}</p></div></article>`;
  }).join('');
  $('timeline').querySelectorAll('[data-trace]').forEach(el=>el.onclick=()=>traceModal(el.dataset.trace));
  $('mode').className='tag'+(report?(data.complete?' good':' warn'):'');
  set('mode',local?'Private calculation':running?'Running…':report?data.complete?'Completed':'Attribution held':'Local preview');
  document.querySelector('.investigation h2').textContent=local?'Local analysis':'Agent investigation';
  $('run').disabled=running;
  $('run').innerHTML=local?icon('layers')+'Edit counts':running?icon('nodes')+'Investigating…':report?icon('replay')+'Run again':icon('play')+'Run agents';
  if(report){
    $('runNote').innerHTML=`<button class="plain">View trace (${steps.length}) ${icon('up')}</button>`;
    $('runNote').firstElementChild.onclick=()=>traceModal();
  }else set('runNote',local?'Excluded from agent tools':running?'In this browser':'Rule-based · No key needed');
}
async function run(){
  if(running)return;
  if(data.id==='custom')return edit();
  const rev=++revision;
  running=true; report=null; steps=[]; timeline();
  try{
    const {runGuided}=await import('./protocol-guided.mjs');
    const result=await runGuided(data.id,data.threshold,async step=>{
      if(rev!==revision)throw new Error('Selection changed');
      steps.push(step);timeline();
      await new Promise(resolve=>setTimeout(resolve,620));
    });
    if(rev!==revision)return;
    if(result.steps.at(-1)?.result.verdict!==data.verdict)throw new Error('Investigation incomplete');
    report=result;running=false;timeline();
  }catch(err){
    if(rev!==revision)return;
    console.error('Guided run failed',err);
    running=false;steps=[];timeline();
    set('runNote','Run unavailable. Retry or check the figures below.');
  }
}
$('run').onclick=run;
function crossCheck(d){
  if(!shared.includes(d.id))return '<a class="plain" href="#evidence">See evidence '+icon('down')+'</a>';
  return `<a class="peerLink" href="https://riskrca-review.vercel.app/#case=${d.id}&amp;threshold=${d.threshold}" target="_blank" rel="noopener noreferrer">Verify on a second site ${icon('up')}</a>`;
}
function figures(){
  const d=data;
  const group=(label,w)=>`<div><small>${label}</small><strong>${fmt(w.rate)}<em>%</em></strong><span>${counts(w)}</span></div>`;
  $('rates').innerHTML=group('Baseline',d.baseline)+icon('arrow')+group('Current',d.current)+
    `<div class="change ${d.delta<0?'fall':''}"><small>Net change</small><strong>${signed(d.delta,d.threshold)} <em>pp</em></strong><span>Percentage points</span></div>`;
  draw(d,view);
  const rows=d.segments.map(s=>`<tr><td>${esc(s.name)}</td>${[s.baseline,s.current].map(w=>`<td>${pct(w.rate)}<small>${counts(w)}</small></td>`).join('')}<td>${signed(s.mix)}</td><td>${signed(s.within)}</td></tr>`);
  set('tableTitle',d.complete?(d.id==='public'?'Borough breakdown':'Segment breakdown'):d.segments.length?'Supplied counts':'Sample coverage');
  $('breakdown').innerHTML=!d.complete&&d.segments.length?
    `<table><thead><tr><th>Group</th><th>Known rate · prior</th><th>Current</th><th>Unknowns</th></tr></thead><tbody>${d.segments.map(s=>`<tr><td>${esc(s.name)}</td><td>${pct(s.baseline.rate)}</td><td>${pct(s.current.rate)}</td><td>${s.baseline.unknown||0} / ${s.current.unknown||0}</td></tr>`).join('')}</tbody></table>`:d.complete?`<table><thead><tr><th>Segment</th><th>Baseline</th><th>Current</th><th>Mix effect<br>(pp)</th><th>Rate effect<br>(pp)</th></tr></thead>
    <tbody>${rows.join('')}<tr><td>Total</td><td>${pct(d.baseline.rate)}</td><td>${pct(d.current.rate)}</td><td>${signed(d.mix)}</td><td>${signed(d.within)}</td></tr></tbody></table>`:
    `<table><thead><tr><th>Window</th><th>Selected</th><th>Unknown</th><th>Rejected / known</th></tr></thead><tbody>
    ${[d.baseline,d.current].map(w=>`<tr><td>${w.date}</td><td>${w.n+w.unknown}</td><td>${w.unknown}</td><td>${counts(w)}</td></tr>`).join('')}</tbody></table>`;
  const note=$('contributionNote');
  note.hidden=!d.complete;
  note.textContent='';
  if(d.complete){
    // Show the arithmetic behind the most easily confused rate contribution.
    const eligible=d.segments.filter((s,i)=>s.delta!==0&&d.segmentReview.items[i].sufficient);
    const flagged=d.segments.filter((s,i)=>d.segmentReview.items[i].flagged);
    const sameDirection=flagged.filter(s=>s.within*d.delta>0);
    const segments=sameDirection.length?sameDirection:flagged.length?flagged:eligible;
    const row=segments.sort((a,b)=>Math.abs(b.delta-b.within)-Math.abs(a.delta-a.within))[0];
    note.textContent='The last two columns show contributions to the total in percentage points.';
    if(row){
      const share=(row.baseline.weight+row.current.weight)/2;
      const deltaText=signed(row.delta,d.threshold),effectText=signed(row.within);
      const shareText=signed(share).replace(/^\+/,'');
      const numeric=label=>Number(label.replace('−','-'));
      const approx=Math.abs(numeric(shareText)*numeric(deltaText)/100-numeric(effectText))>1e-12;
      note.textContent=`${row.name} · ${deltaText} pp rate change × ${shareText}% average share ${approx?'≈':'='} ${effectText} pp of the total change.`;
    }
  }
  $('threshold').value=d.threshold;
  set('thresholdValue',d.threshold+' pp');
  set('sensitivity',!d.complete?'Coverage failed. Lowering the threshold cannot unlock attribution.':
    d.material?'The change meets the threshold and passes all checks. Raise the threshold to test the alert.':d.summary);
  $('pass').className='tag '+(d.material?'good':'warn');
  set('pass',passCount(d)+' of 5 passed');
  const expanded=[...$('checks').querySelectorAll('details[open]')].map(el=>el.dataset.key);
  $('checks').innerHTML=d.checks.map((c,i)=>`<details data-key="${i}" ${expanded.includes(String(i))?'open':''}><summary><span class="${c.pass?'':'failed'}" aria-label="${c.pass?'Pass':'Check failed'}">${icon(c.pass?'pass':'info')}</span>${esc(c.label)}${icon('down')}</summary><p>${esc(c.detail)}</p></details>`).join('');
  let headline=d.headline,summary=d.summary;
  if(d.material&&d.id==='mix'){
    headline='Both group rates fell. The overall rate rose.';
    summary='New advertisers grew from 20% to 60% of traffic. That added 8 pp, outweighing a 1 pp drop within both groups.';
  }else if(d.material&&d.id==='drift'){
    summary='Traffic shares held steady. Rates rose by 3 pp for established advertisers and 8 pp for new ones.';
  }
  $('callout').innerHTML=`<aside class="finding ${d.material?'':'warn'}"><span class="glyph">${icon(d.material?'light':'info')}</span><div><h3>${esc(headline)}</h3><p>${esc(summary)}</p></div>${crossCheck(d)}</aside>`;
  surface(d,show);
  renderDecision();
}
function select(id,threshold=2){
  const result=investigate(id,{threshold,rows:id==='custom'?customRows:undefined});
  if(!Number.isInteger(threshold*2))throw new RangeError('Invalid slider value');
  if(data?.id!==id||id==='custom')view=id==='offset'||id==='public'?'rates':'mix';
  data=result;revision++;running=false;steps=[];report=null;decision=null;
  const custom=id==='custom';
  set('source',data.source);
  set('caseNo',custom?'Local':'Case 0'+(1+shared.indexOf(id)));
  set('caseName',custom?'Examples':data.title);
  set('title',custom?'What changed in your data?':!data.complete?'Can we trust this change?':id==='public'?'What changed in NYC?':id==='offset'?'What did the total hide?':id==='drift'?'Which rates changed?':'Why did rejections rise?');
  $('cases').innerHTML=cases.map(c=>`<button data-case="${c.id}" aria-current="${id===c.id}"><span>${c.title}<small>${c.source}</small></span>${id===c.id?icon('check'):''}</button>`).join('');
  $('cases').querySelectorAll('button').forEach(b=>b.onclick=()=>{select(b.dataset.case);$('choose').focus();});
  picker(false);figures();timeline();
}
window.riskRCA=Object.freeze({
  getState:()=>data.id==='custom'?null:{id:data.id,threshold:data.threshold},
  selectCase(id,threshold){
    if(!shared.includes(id))throw new Error('Only public cases can be opened');
    select(id,threshold);
    $('investigation').scrollIntoView();
  }
});
function picker(open){$('cases').hidden=!open;$('choose').setAttribute('aria-expanded',open);}
$('choose').onclick=()=>picker($('cases').hidden);
document.addEventListener('click',e=>{if(!e.target.closest('.picker'))picker(false);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('cases').hidden){picker(false);$('choose').focus();}});
$('threshold').oninput=e=>select(data.id,Number(e.target.value));
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;draw(data,view);});
const links=[...document.querySelectorAll('nav a')];
function active(){
  const idx=$('assistant').getBoundingClientRect().top<=100?2:$('evidence').getBoundingClientRect().top<=100?1:0;
  links.forEach((a,i)=>a.classList.toggle('active',i===idx));
}
document.addEventListener('scroll',active,{passive:true});

function method(){
  show('How the numbers work',`<p>${metric(data)} Changes are measured in percentage points (pp).</p>
  ${data.id==='partial'?'<h3>Where the sample stops</h3><p>The frozen France sample covers two Mondays, July 27 and August 3, 2026. The collection quota interrupted pagination. Eleven selected ads have unknown outcomes, so the classified sample cannot establish a market trend.</p>':'<h3>Separate two effects</h3>'+`<p>For each segment, multiply its change in group share by its average event rate. That is the mix effect. Multiply its change in event rate by its average group share for the rate effect.</p>
  <p>These contributions add up to the overall change before rounding. This accounting does not prove causality.</p>`}
  <h3>Check uncertainty</h3><p>The descriptive 95% interval for this change is ${interval(data)}. It assumes independent observations and cannot correct incomplete coverage. An aggregate alert needs all five checks. Large group movements are screened separately.</p>
  <a href="./EVIDENCE.md" target="_blank" rel="noopener">Read the method and data sources ↗</a>`);
}
$('method').onclick=$('more').onclick=method;
$('network').onclick=()=>{
  const url=new URL('./riskrca',location.href).href;
  show('Open agent network',`<p>Use this network address from another compatible agent site.</p><pre>${esc(url)}</pre>
    <div class="toolbox"><button id="copy" class="secondary">Copy address</button><a href="./riskrca.network.json" target="_blank" rel="noopener">Network JSON ↗</a><a href="./agent-manifest.json" target="_blank" rel="noopener">Manifest ↗</a></div>
    <h3>Four agents, four public reads</h3><p>The lead reads a public case, asks the verifier to check it, then requests a breakdown when coverage allows. The strategist proposes a human review.</p>
    <p>Other sites can read public examples through an isolated bridge. They cannot switch your example, see your custom counts or retrieve your decisions.</p>
    ${shared.includes(data.id)?'<p>'+crossCheck(data)+'</p>':''}
    <h3>Choose how to run it</h3><p>Run agents uses a local rule-based policy. Agent chat runs the same network with a model you configure. A proposed case switch needs your confirmation. Neither mode can change an ad policy.</p>`);
  $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(url);set('copy','Copied');}catch{set('copy','Select the address above');}};
};
$('tips').onclick=()=>{
  const samples=[
    'Why did the overall rejection share rise in the mix example?',
    'What did the flat total hide in the offset example?',
    'Check the public NYC 311 example. What changed and can I infer a longer repair time?',
    'Which checks failed in the France sample?',
    'What should a reviewer do about drift at a 5 pp threshold?',
    'Open the drift example at a 5 pp threshold.'
  ];
  show('Questions for your model',`<p>Choose a question to fill the chat box. Review it before sending. A provider key is required for chat.</p>
    ${samples.map((q,i)=>`<button class="prompt" data-prompt="${i}">${esc(q)} ${icon('arrow')}</button>`).join('')}<p id="promptMessage" role="status"></p>`);
  $('body').querySelectorAll('.prompt').forEach(button=>button.onclick=()=>{
    const field=$('ns-input');
    if(!field||field.disabled)return set('promptMessage','Chat is unavailable. Try Run agents instead.');
    if(field.value.trim())return set('promptMessage','There is an unsent message. Clear it first to load a question.');
    close();field.value=samples[Number(button.dataset.prompt)];field.focus();field.scrollIntoView({block:'center'});
  });
};

function renderDecision(){
  set('action',decision?decision.choice+' · '+decision.reason+' · Saved in this view only.':data.action);
  $('decide').innerHTML=(decision?'Edit decision':'Record decision')+icon('arrow');
}
$('decide').onclick=()=>{
  show('Record a review decision',`<p>${esc(data.action)}</p><form id="reviewForm">
    <label for="choice">Decision</label><select id="choice"><option>Request more evidence</option><option>Monitor the next window</option><option>Review matched examples</option><option>Decline recommendation</option></select>
    <label for="reason">Your rationale</label><textarea id="reason" rows="3" required maxlength="500" placeholder="Which finding shaped your decision?"></textarea>
    <p>This note stays in the current view. Printing and exporting include your note. Save a copy before changing inputs or leaving. No policy will change.</p>
    <button class="primary">Save locally</button></form>`);
  if(decision){$('choice').value=decision.choice;$('reason').value=decision.reason;}
  $('reviewForm').onsubmit=e=>{
    e.preventDefault();
    if(!$('reason').value.trim())return $('reason').focus();
    decision={choice:$('choice').value,reason:$('reason').value.trim(),at:new Date().toISOString(),production_action_authorized:false};
    renderDecision();close();
  };
};
$('export').onclick=()=>{
  const payload={schema:'riskrca.report.v1',created:new Date().toISOString(),evidence:data,agent_run:report,decision,production_action_authorized:false};
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='RiskRCA-'+data.id+'.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
};
function edit(){
  const seed=data.segments.length&&data.id!=='public'?data:investigate('mix');
  show('Compare your own counts',`<p>Use 2–8 distinct segments covering all classified observations in both windows. Enter aggregate counts only. Unknown outcomes are extra to the classified counts. Your data stays in this tab unless you export it.</p>
    <div class="imports"><button type="button" class="secondary" id="browse">Import CSV</button><input type="file" hidden id="countsCSV" accept=".csv,text/csv"><a href="./inputs-example.csv" download>Download template ${icon('save')}</a><span id="importStatus" role="status">A valid file replaces the rows below.</span></div>
    <form id="editForm"><div class="scroll"><div id="rows"><div class="editrow head"><span>Segment</span><span>Prior known</span><span>Rejected</span><span>Now known</span><span>Rejected</span><span>Prior unknown</span><span>Now unknown</span><span></span></div></div></div>
    <div class="coverageLine"><label for="coverage">Source coverage</label><select id="coverage"><option value="unverified">I haven’t checked coverage</option><option value="complete">All records present and classified</option><option value="incomplete">Missing records or outcomes</option></select></div>
    <p class="hint">Choose complete only if both windows include every eligible record and all outcomes are known. You can still inspect partial counts.</p>
    <div class="toolbox"><button type="button" class="secondary" id="addrow">+ Segment</button><button class="primary">Calculate locally</button></div><p class="problem" role="alert" id="problem"></p></form>`,true);
  function add(s){
    const row=document.createElement('div');row.className='editrow values';
    row.innerHTML=`<input maxlength="48" aria-label="Segment" required>${['Baseline ads','Baseline rejected','Current ads','Current rejected','Baseline unknown','Current unknown'].map((label,i)=>`<input type="number" step="1" min="${i===0||i===2?1:0}" max="1000000000" aria-label="${label}" required>`).join('')}<button type="button" aria-label="Remove segment">${icon('x')}</button>`;
    row.children[5].value=row.children[6].value=0;
    if(s)[s.name,s.baseline.n,s.baseline.rejected,s.current.n,s.current.rejected,s.baseline.unknown||0,s.current.unknown||0].forEach((v,i)=>row.children[i].value=v);
    row.lastElementChild.onclick=()=>{row.remove();limit();};
    $('rows').append(row);limit();
  }
  function limit(){
    const count=$('rows').children.length-1;
    $('addrow').disabled=count>=8;
    $('rows').querySelectorAll('button').forEach(b=>b.disabled=count<=2);
  }
  seed.segments.forEach(add);
  $('coverage').value=data.id==='custom'?data.coverage:'unverified';
  const input=$('countsCSV'), form=$('editForm');
  $('browse').onclick=()=>input.click();
  input.onchange=async()=>{
    const file=input.files?.[0];
    if(!file)return;
    input.value='';
    set('problem','');
    set('importStatus','Checking file locally…');
    $('browse').disabled=true;
    form.inert=true;
    const current=()=>$('modal').open&&$('editForm')===form;
    try{
      const rows=await readCounts(file);
      if(!current())return;
      $('rows').querySelectorAll('.values').forEach(row=>row.remove());
      rows.forEach(add);
      $('coverage').value=rows[0].coverage || 'unverified';
      set('importStatus',rows.length+' segments loaded. Review before calculating.');
    }catch(err){
      if(!current())return;
      set('importStatus','Rows unchanged.');
      set('problem',err.message);
    }finally{
      if(current()){$('browse').disabled=false;form.inert=false;}
    }
  };
  $('addrow').onclick=()=>add();
  $('editForm').onsubmit=e=>{
    e.preventDefault();
    const rows=[...$('rows').querySelectorAll('.values')].map(row=>{
      const [name,b,k,c,l,u,v]=row.querySelectorAll('input');
      return {name:name.value,coverage:$('coverage').value,baseline:{n:+b.value,rejected:+k.value,unknown:+u.value},current:{n:+c.value,rejected:+l.value,unknown:+v.value}};
    });
    try{
      investigate('custom',{rows,threshold:data.threshold});
      customRows=rows;select('custom',data.threshold);close();
    }catch(err){set('problem',err.message);}
  };
}
// Regenerate on print so a previous case or a discarded note cannot leak.
window.addEventListener('beforeprint',()=>{
  $('memo').innerHTML=brief(data,report,decision);
});
window.addEventListener('afterprint',()=>$('memo').replaceChildren());
$('print').onclick=()=>window.print();
$('custom').onclick=edit;
const requested=new URLSearchParams(location.search).get('case');
if(shared.includes(requested)) $('dispatch').hidden=true;
select(shared.includes(requested)?requested:'mix');


// A recorded excerpt is intentionally separate from guided runs and live chat.
function replayNav(city) {
  return `<div class="replay-nav" role="group" aria-label="Recorded model runs">
    <button data-replay="mix" aria-pressed="${city===false}">Traffic mix</button>
    <button data-replay="city" aria-pressed="${city===true}">NYC 311</button>
    <button data-replay="traces" aria-pressed="${city==='traces'}">Agent calls</button>
  </div>`;
}
function showMixReplay(){
  const d=investigate('mix',{threshold:2});
  show('Four successful reads. One wrong answer.',`
    <div class="replay">${replayNav(false)}
    <p>Traffic mix · 2 pp threshold · Recorded Qwen3-0.6B trial on a local Mac</p>
    <blockquote><small>Model answer · excerpt</small>“The observed rate moved from 16 pp to 7 pp, meeting the 2 pp threshold.”</blockquote>
    <div class="recount">
      <div><small>Baseline</small><strong>${pct(d.baseline.rate)}</strong>${counts(d.baseline)}</div>
      <div><small>Current</small><strong>${pct(d.current.rate)}</strong>${counts(d.current)}</div>
      <div><small>Change</small><strong>${signed(d.delta,d.threshold)} pp</strong>${signed(d.mix)} mix · ${signed(d.within)} rates</div>
    </div>
    <p><b>The rate rose.</b> The model used the ending rate as the starting rate and treated the change as an endpoint.</p>
    <details><summary>How were the four results obtained?</summary>
      <p>The prompt named the tools and the first response started with a tool-call tag. The model requested the reads together. It did not wait for the coverage check. The numbers above are recomputed here from the example counts.</p>
      <a href="https://github.com/bobaoxu2001/riskrca-open/blob/main/docs/model-tool-first.json#L31-L186" target="_blank" rel="noopener">Read the recorded calls and answer ↗</a>
    </details>
    <div class="toolbox"><a class="primary" href="?case=mix" target="_blank" rel="noopener">Inspect counts in a new tab ↗</a><a href="https://github.com/bobaoxu2001/riskrca-open/blob/main/docs/model-evaluation.md" target="_blank" rel="noopener">All model trials ↗</a></div>
    </div>`,true);
};
function showCityReplay(){
  const d=investigate('public',{threshold:3.75});
  const brooklyn=d.segmentReview.items.find(s=>s.name==='Brooklyn');
  show('One answer. Both sides of the threshold.',`
    <div class="replay">${replayNav(true)}
    <p>NYC 311 · Recorded Qwen3-4B trial · Counts only, no verifier call</p>
    <blockquote class="quotes"><small>Two excerpts from the same answer</small>
      <span>“a delta of +3.51 pp, <b>above</b> the 3.75 pp threshold.”</span>
      <span>“The rate increased by 3.51 pp, which is <b>below</b> the 3.75 pp threshold for alert.”</span>
    </blockquote>
    <div class="recount">
      <div><small>Two boroughs</small><strong>${signed(d.delta,d.threshold)} pp</strong>${d.material?'Review':'Monitor'}</div>
      <div><small>Threshold</small><strong>${d.threshold} pp</strong>Same for both</div>
      <div><small>Brooklyn</small><strong>${signed(brooklyn.delta,d.threshold)} pp</strong>${brooklyn.flagged?'Review':'Monitor'}</div>
    </div>
    <p><b>Only Brooklyn crosses the threshold.</b> The overall rise is smaller. Brooklyn also passes the adjusted interval check. Review closure timestamps before changing staffing.</p>
    <details><summary>What did the model see?</summary>
      <p>The model read counts for heat and hot water requests. It stopped before checking either borough. The rate measures requests with no recorded closure on the filing date. It cannot tell us when a repair happened. These figures are recalculated from the public counts.</p>
      <a href="./data/model-sequence.json" download>Download all five trials with the full answers</a>
    </details>
    <div class="toolbox">${crossCheck(d)}<a href="./sources/nyc-311.json" target="_blank" rel="noopener">Source counts ↗</a></div>
    </div>`,true);
}
async function showTraces(){
  show('Did the model wait for evidence?',`<div class="replay">${replayNav('traces')}
    <div id="trace-panel" aria-live="polite">Loading recorded calls…</div></div>`,true);
  const panel=$('trace-panel');
  try {
    const {mountTraces}=await import('./trace-view.mjs');
    if(panel.isConnected)await mountTraces(panel);
  } catch {
    panel.textContent='The two trial files could not be compared. Reopen this view to try again.';
  }
}
$('modelTest').onclick=showMixReplay;
$('body').addEventListener('click',e=>{
  const choice=e.target.closest('[data-replay]');
  if(!choice||choice.getAttribute('aria-pressed')==='true')return;
  if(choice.dataset.replay==='traces')showTraces();
  else if(choice.dataset.replay==='city')showCityReplay();else showMixReplay();
  document.querySelector('[data-replay][aria-pressed=true]').focus({preventScroll:true});
});
if(location.hash==='#model-replay')showMixReplay();
if(location.hash==='#nyc-replay')showCityReplay();
if(location.hash==='#model-traces')showTraces();
