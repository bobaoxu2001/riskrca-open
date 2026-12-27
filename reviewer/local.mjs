import { LIMIT, parseClaim, verifyClaim } from './claim.mjs';

// The demonstration is bundled so opening a local file and trying the example
// both work after the page has loaded, even with the network disconnected.
const sample = {
  schema:'riskrca.claim.v1', threshold:2, production_action_authorized:false,
  rows:[
    {name:'Established',baseline:{n:8000,rejected:400},current:{n:4000,rejected:160}},
    {name:'New',baseline:{n:2000,rejected:500},current:{n:6000,rejected:1440}},
  ],
  claim:{delta:7,mix:0,within:7,verdict:'RATE_SHIFT',action:'REVIEW_RATES'},
};

const $ = id => document.getElementById(id);
const fmt = n => String(+n.toFixed(2));
const pct = n => fmt(n)+'%';
const pp = n => (n>=.005?'+':n<=-.005?'−':'')+fmt(Math.abs(n))+' pp';
const fraction = w => w.rejected.toLocaleString('en-US')+' / '+w.n.toLocaleString('en-US');
const words = {
  MIX_SHIFT:'Mix shift', RATE_SHIFT:'Rate shift', MIXED_SHIFT:'Both factors',
  MONITOR:'Monitor', INSUFFICIENT:'Insufficient', CHECK_MIX:'Check mix',
  REVIEW_RATES:'Review rates', REVIEW_BOTH:'Review both',
  GATHER_DATA:'Gather data', REVIEW_SEGMENTS:'Review groups',
};

function line(table, values, mismatch=false) {
  const row=table.insertRow();
  values.forEach((value,index)=>{
    const cell=document.createElement(index?'td':'th');
    if(!index) cell.scope='row';
    else if(table.id==='local-rows') cell.dataset.label=table.closest('table').tHead.rows[0].cells[index].textContent;
    if(mismatch&&index===values.length-1){
      cell.className='mismatch';
      cell.setAttribute('aria-label','Mismatch · '+value);
      value='× '+value;
    }
    cell.textContent=value;
    row.append(cell);
  });
}

function compare({computed:d,checks},claim){
  const table=$('local-table').tBodies[0];
  table.replaceChildren();
  const labels={delta:'Total change',mix:'Group mix',within:'Within groups',verdict:'Verdict',action:'Action'};
  for (const {id,pass} of checks){
    if (id==='balance') continue;
    let x=d[id], y=claim[id];
    if(typeof x==='number'){
      // When rounding hides a real difference, show the full values.
      if(!pass && pp(x)===pp(y)) [x,y]=[x+' pp',y+' pp'];
      else [x,y]=[pp(x),pp(y)];
    }else [x,y]=[words[x],words[y]];
    line(table,[labels[id],x,y],!pass);
  }
  const rows=$('local-rows');
  rows.replaceChildren();
  d.segments.forEach(({name,baseline,current,delta},i)=>
    line(rows,[name,fraction(baseline),fraction(current),pp(delta)+(d.screen[i].flagged?' · Flag':'')]));
}

function paths(d){
  // Only computed numbers and static labels enter the path markup.
  const path=(title,mid)=>`<div class="path"><h3>${title}</h3><div class="trip">
    <b>${pct(d.baseline)}</b><small>${pp(mid-d.baseline)}<i></i></small>
    <b>${pct(mid)}</b><small>${pp(d.current-mid)}<i></i></small><b>${pct(d.current)}</b>
  </div></div>`;
  $('local-paths').innerHTML=path('Change group mix, then rates',d.atOldRates)+
    path('Change rates, then group mix',d.atOldWeights);
  $('local-change').textContent='Two paths to '+pp(d.delta);
  const count=d.screen.filter(s=>s.flagged).length;
  const note=!d.sufficient?' An alert requires enough observations of both outcomes.':
    d.masked?' The total misses the alert, but '+count+(count===1?' group warrants':' groups warrant')+' review.':
    ' Values are rounded for display.';
  $('local-explanation').textContent='Averaging both orders gives '+pp(d.mix)+' from group mix and '+
    pp(d.within)+' from rates within groups.'+note;
}

export function mountLocal() {
  let version=0, packet, report, synthetic=false;
  const picker=$('claim-file'), result=$('local-result');
  const status=(text,error=false)=>{
    $('local-status').textContent=text;
    $('local-status').classList.toggle('error',error);
  };
  function clear(){
    version++;
    packet=report=null;
    synthetic=false;
    picker.value='';
    $('local-guide').hidden=false;
    result.hidden=$('clear-local').hidden=true;
    result.removeAttribute('data-state');
    for(const id of ['local-paths','local-rows','local-title','local-summary','local-change',
      'local-explanation','local-source','local-signal']) $(id).replaceChildren();
    $('local-table').tBodies[0].replaceChildren();
    document.querySelector('.local-rows').open=false;
    status('2–8 groups · Up to 32 KiB');
  }
  function render(input,corrected=false){
    const review=verifyClaim(input);
    if (!review.valid) return status(review.error,true);
    packet=input;
    report=review;
    const {checks,ok,balanced,arithmeticOK}=review;
    const totalOK=checks[0].pass;
    $('local-guide').hidden=true;
    result.hidden=$('clear-local').hidden=false;
    result.dataset.state=ok?'matched':'rejected';
    if(!corrected) synthetic=input===sample;
    status((synthetic?'Synthetic example · ':'')+input.rows.length+' groups · '+input.threshold+' pp threshold');
    $('local-signal').textContent=(ok?'Consistent claim':'Mismatch detected')+' · '+
      checks.filter(c=>c.pass).length+'/'+checks.length+' checks passed';
    $('local-title').textContent=ok?(corrected?'The rebuilt claim matches.':'The claim matches the counts.'):
      arithmeticOK?'The decision disagrees.':!totalOK?'The total disagrees.':
      balanced?'Right total. Wrong explanation.':'The split does not add up.';
    $('local-source').textContent='Source unverified · Local only';
    paths(review.computed);
    compare(review,input.claim);
    $('local-summary').textContent=corrected?'Only the claim changed. Your counts and original file are untouched.':
      ok?'The calculation agrees with the supplied counts. Confirm coverage with the source before drawing conclusions.':
      arithmeticOK?'The numbers reconcile. The verdict or action conflicts with the review rules.':
      !totalOK?'The change calculated from the two windows differs from the submitted total.':
      !balanced?'The two stated contributions fail to sum to the submitted total.':
      'Both stories add up. Only the rebuilt split fits the group counts.';
    $('apply-fix').hidden=ok;
    $('download-claim').textContent=corrected?'Save corrected JSON ↓':ok?'Save JSON ↓':'Save original claim ↓';
    $('local-title').focus({preventScroll:true});
    if (matchMedia('(max-width:780px)').matches) result.scrollIntoView({block:'start'});
    else window.scrollTo(0,0);
  }
  $('try-wrong').onclick=()=>{ clear(); render(sample); };
  $('apply-fix').onclick=()=>{
    if (packet && report?.correction) render({...packet,claim:report.correction},true);
  };
  $('clear-local').onclick=()=>{ clear(); picker.focus(); };
  $('download-claim').onclick=()=>{
    if (!packet) return;
    const file=new Blob([JSON.stringify(packet,null,2)+'\n'],{type:'application/json'});
    const link=document.createElement('a');
    link.href=URL.createObjectURL(file);
    link.download='Second-Look-claim.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  };
  picker.onchange=async ()=>{
    const file=picker.files[0];
    if(!file) return;
    clear();
    const reading=version;
    if(file.size>LIMIT) return status('Choose one UTF-8 JSON file up to 32 KiB.',true);
    let text;
    try{
      text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    }catch{
      if(reading===version) status('Cannot read this file as UTF-8. Choose a UTF-8 JSON file.',true);
      return;
    }
    if(reading!==version) return;
    let input;
    try { input=parseClaim(text); }
    catch(error){ return status(error.message,true); }
    render(input);
  };
  return function switchView(local){
    clear();
    document.body.classList.toggle('local-mode',local);
    $('local').hidden=!local;
    $(local?'local-link':'public-link').setAttribute('aria-current','page');
    $(local?'public-link':'local-link').removeAttribute('aria-current');
    window.scrollTo(0,0);
  };
}
