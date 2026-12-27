import {cards} from './cards.mjs';
import {facts,instructions,labels,question,read,rules,score} from './probe.mjs';
import {arms,metrics,route,replay,usage} from './analysis.mjs';

const el=id=>document.getElementById(id);
const element=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
const n=value=>value.toLocaleString('en-US');
const pp=value=>(value>0?'+':'')+Number(value.toFixed(2))+' pp';
const result=r=>r.error?'Stopped':r.answer;
const match=(r,c)=>!r.error&&score(r.answer,c.expected);

function describe(c,d) {
  const change='Overall '+pp(d.delta)+'. ';
  const gaps=d.checks.filter((s,i)=>i<2&&!s.pass).map(s=>s.detail);
  if(gaps.length)return gaps.join(' ');
  const flagged=d.segmentReview.items.filter(s=>s.flagged).map(s=>s.name+' '+pp(s.delta));
  if(d.segmentReview.masked)return change+flagged.join(' and ')+' pass the adjusted group check. No overall alert.';
  if(!d.material)return change+(d.checks[3].pass?'The overall interval includes zero.':'Below the '+c.threshold+' pp threshold.')+' No group alert.';
  return change+'Mix '+pp(d.mix)+', within-group rates '+pp(d.within)+'. '+(c.expected==='BOTH'?'Both have equal magnitude.':'The larger absolute contribution determines the review.');
}

function showCheck(name,d) {
  const data=read(d,name);
  const box=el('finding');
  box.replaceChildren();
  for(const button of document.querySelectorAll('.buttons button'))button.setAttribute('aria-pressed',String(button.id===name));
  if(data.withheld)box.textContent='Withheld. Resolve coverage or minimum counts before comparing groups.';
  else if(name==='groups'){
    for (const g of data.groups) {
      const line=element('div',g.group+'  ·  '+pp(g.changePP));
      line.append(element('b',g.adjustedFlag?'Flagged':g.sufficient?'No flag':'Sparse'));
      box.append(line);
    }
  } else if(name==='windows'){
    box.textContent='Overall '+pp(data.changePP)+' · 95% interval '+data.intervalPP.map(pp).join(' to ')+'. '+
      (data.meetsThreshold?'Meets':'Below')+' threshold. Minimum counts '+(data.sufficient?'met.':'failed.');
  } else box.textContent='Mix '+pp(data.mixPP)+' · Within groups '+pp(data.withinGroupRatesPP)+'. These add up to the overall change.';
}

function start(log) {
  const totals=metrics(log);
  const order=Object.keys(arms);
  const picker=el('case');
  let current=-1,sequence=0;
  const grid=document.querySelector('#all tbody');
  const active=()=>cards[current];
  const currentTrial=()=>log.trials[current];
  for (const [i,c] of cards.entries()) {
    picker.add(new Option(c.id,c.id));
    const row=element('tr','');
    const use=element('button',c.id+' ↗');
    use.onclick=()=>{choose(i);reveal();picker.focus();};
    const cell=element('td','');
    cell.append(use);
    row.append(cell,element('td',c.expected));
    for(const arm of order){
      const run=log.trials[i][arm];
      const td=element('td',result(run)+(match(run,c)?' ✓':' ×'));
      td.className=match(run,c)?'good':'bad';
      row.append(td);
    }
    grid.append(row);
  }
  for(const arm of order){
    const t=totals[arm];
    const block=element('article','');
    block.append(element('span',arms[arm]),element('strong',t.correct+' / '+cards.length));
    const meter=element('meter','');
    meter.max=cards.length;
    meter.value=t.correct;
    meter.setAttribute('aria-label',arms[arm]+' correct');
    block.append(meter,element('small',n(t.tokens)+' tokens · '+(t.ms<1000?Math.round(t.ms)+' ms':(t.ms/1000).toFixed(1)+' s')));
    el('totals').append(block);
  }
  document.querySelector('a[href="#method"]').onclick=()=>el('method').open=true;
  el('policy').textContent=instructions;
  el('cost').textContent='Scores count exact code matches after trimming whitespace. Each miss or failure scores zero. The two model runs used '+
    totals.plain.calls+' and '+totals.checks.calls+' generations. The tool-enabled model received '+totals.checks.reads+
    ' read results. Tokens include input and output across all generations. Times sum recorded trials on one Mac, excluding model loading. No paid inference.';
  const choice=el('choice');
  choice.add(new Option('Your call (optional)',''));
  for(const [key,label] of Object.entries(labels))choice.add(new Option(key+' · '+label,key));
  function choose(i) {
    sequence++;
    current=(i+cards.length)%cards.length;
    const c=active(),d=facts(c);
    picker.value=c.id;
    history.replaceState(null,'','?case='+c.id);
    el('id').textContent=c.id+' / Synthetic rejection counts';
    el('context').textContent='Coverage '+c.coverage+' · Alert threshold '+c.threshold+' pp';
    el('counts').replaceChildren();
    for(const {name,baseline:b,current:r} of c.rows){
      const row=element('tr','');
      const pair=w=>n(w.rejected)+' / '+n(w.n);
      row.append(element('td',name),element('td',pair(b)),element('td',pair(r)));
      el('counts').append(row);
    }
    for(const button of document.querySelectorAll('.buttons button')){
      button.setAttribute('aria-pressed','false');
      button.onclick=()=>showCheck(button.id,d);
    }
    el('finding').textContent='Try any calculation. These checks run in your browser.';
    el('verified').textContent='';
    el('repeat').disabled=false;
    el('answer').hidden=true;
    el('blind').hidden=false;
    el('raw').open=false;
    choice.value='';
    el('reveal').textContent='Compare decisions';
  }
  async function repeat() {
    const button=el('repeat'),seq=++sequence;
    button.disabled=true;
    el('verified').textContent='Running recorded calls against fresh local calculations…';
    try {
      const live=await replay(active(),currentTrial());
      if(seq!==sequence)return;
      el('verified').textContent=live.matches
        ? live.receipts.length+' fresh results match the recording. The decision still needs review.'
        : 'The recorded results no longer match. Inspect the raw data.';
    } catch {
      if(seq===sequence)el('verified').textContent='Could not reproduce the recorded calls.';
    } finally {if(seq===sequence)button.disabled=false;}
  }
  function reveal() {
    const c=active(),d=facts(c),trial=currentTrial();
    el('blind').hidden=true;
    el('answer').hidden=false;
    el('correct').textContent=c.expected+' · '+labels[c.expected];
    el('reason').textContent=describe(c,d);
    el('comparison').replaceChildren();
    function line(name,answer,ok){
      const row=element('div','');
      row.className=ok?'good':'bad';
      row.append(element('span',name),element('b',answer),element('strong',ok?'Match':'Miss'));
      el('comparison').append(row);
    }
    if(choice.value)line('Your call',choice.value,choice.value===c.expected);
    for(const arm of order)line(arms[arm],result(trial[arm]),match(trial[arm],c));
    const checked=trial.checks;
    const authorized=rules(d);
    const accepted=!checked.error&&score(checked.answer,authorized);
    const verdict=accepted?'Matches current rules · '+authorized:'Rejected · '+result(checked)+' → '+authorized;
    el('guard').className=accepted?'good':'bad';
    el('guard').replaceChildren(element('strong',verdict),element('span',d.action));
    const missing=!checked.receipts.some(r=>r.tool==='website_windows');
    const used=usage(checked);
    el('route').textContent=route(checked)+' → '+result(checked);
    el('route').append(element('small',used.calls+' generations · '+n(used.tokens)+' tokens. '+
      (missing?'Skipped the overall check. ':'')+(checked.rounds.some(r=>r.calls?.length>1)?'“+” means requested together.':'')));
    document.querySelector('#raw pre').textContent=question(c)+'\n\n'+JSON.stringify(trial,null,2);
    el('reveal').textContent='Compare again';
  }
  el('reveal').onclick=reveal;
  el('repeat').onclick=repeat;
  picker.onchange=()=>choose(cards.findIndex(c=>c.id===picker.value));
  el('next').onclick=()=>choose(current+1);
  el('prev').onclick=()=>choose(current-1);
  el('miss').onclick=()=>{
    for(let step=1;step<=cards.length;step++){
      const i=(current+step)%cards.length;
      if(!match(log.trials[i].checks,cards[i])){choose(i);reveal();return;}
    }
  };
  choice.onchange=()=>{if(!el('answer').hidden)reveal();};
  const id=new URL(location.href).searchParams.get('case');
  choose(Math.max(0,cards.findIndex(c=>c.id===id)));
  el('loading').hidden=true;
  el('lab').hidden=false;
}
try {
  const response=await fetch('../data/bench-v5.json',{credentials:'omit',redirect:'error'});
  if(!response.ok)throw new Error('No log.');
  start(await response.json());
} catch {
  el('loading').textContent='The recorded run is unavailable. Reload to retry.';
}
