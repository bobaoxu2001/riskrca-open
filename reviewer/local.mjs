import {policyPanel} from '../exchange/receipt.mjs';
import { LIMIT, parseClaim, verifyClaim } from './claim.mjs';

// The demonstration is bundled so opening a local file and trying the example
// both work after the page has loaded, even with the network disconnected.
const sample = {
  schema:'riskrca.claim.v2', threshold:2, production_action_authorized:false,
  rows:[
    {name:'Established',baseline:{n:8000,rejected:400},current:{n:4000,rejected:160}},
    {name:'New',baseline:{n:2000,rejected:500},current:{n:6000,rejected:1440}},
  ],
  claim:{delta:7,mix:0,within:7,verdict:'RATE_SHIFT',action:'REVIEW_RATES',targets:[],statuses:['MONITOR','MONITOR']},
};
const wrongTarget = {
  schema:'riskrca.claim.v2', threshold:4, production_action_authorized:false,
  rows:[
    {name:'Group 1',baseline:{n:8000,rejected:400},current:{n:8000,rejected:640}},
    {name:'Group 2',baseline:{n:2000,rejected:500},current:{n:2000,rejected:660}},
  ],
  claim:{delta:4,mix:0,within:4,verdict:'RATE_SHIFT',action:'REVIEW_RATES',targets:[1],statuses:['MONITOR','REVIEW']},
};

const $ = id => document.getElementById(id);
const fmt = n => String(+n.toFixed(2));
const pct = n => fmt(n)+'%';
function pp(n,threshold=0){
  const side=v=>Math.sign(Math.abs(v)-threshold);
  let value=n;
  for(let p=2;p<=12;p++){
    const shown=Number(n.toFixed(p));
    if(Math.sign(shown)===Math.sign(n)&&side(shown)===side(n)){value=shown;break;}
  }
  return (n>0?'+':n<0?'−':'')+Math.abs(value)+' pp';
}
const fraction = w => w.rejected.toLocaleString('en-US')+' / '+w.n.toLocaleString('en-US');
const words = {
  MIX_SHIFT:'Mix shift', RATE_SHIFT:'Rate shift', MIXED_SHIFT:'Both factors',
  MONITOR:'Monitor', INSUFFICIENT:'Insufficient', CHECK_MIX:'Check mix',
  REVIEW_RATES:'Review rates', REVIEW_BOTH:'Review both',
  GATHER_DATA:'Gather data', REVIEW_SEGMENTS:'Review groups', HOLD:'Hold', REVIEW:'Review',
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

function compare({computed:d,checks},claim,threshold){
  const table=$('local-table').tBodies[0];
  table.replaceChildren();
  const labels={delta:'Total change',mix:'Group mix',within:'Within groups',verdict:'Verdict',action:'Action',
    targets:'Review order',statuses:'Row status'};
  for (const {id,pass} of checks){
    if (id==='balance') continue;
    let x=d[id], y=claim[id];
    if(id==='targets'){
      const rows=a=>a.length?'Group '+a.join(' → '):'None';
      [x,y]=[rows(x),rows(y)];
    }else if(id==='statuses'){
      const labels=a=>a.map(v=>words[v]).join(' · ');
      [x,y]=[labels(x),labels(y)];
    }else if(typeof x==='number'){
      // When rounding hides a real difference, show the full values.
      if(!pass && pp(x)===pp(y)) [x,y]=[x+' pp',y+' pp'];
      else [x,y]=[pp(x,id==='delta'?threshold:0),pp(y,id==='delta'?threshold:0)];
    }else [x,y]=[words[x],words[y]];
    line(table,[labels[id],x,y],!pass);
  }
  const rows=$('local-rows');
  rows.replaceChildren();
  d.segments.forEach(({name,baseline,current,delta},i)=>
    line(rows,[(i+1)+'. '+name,fraction(baseline),fraction(current),pp(delta,threshold)+' · '+words[d.statuses[i]]]));
}

function paths(d,threshold,assignment){
  if(assignment){
    $('local-change').textContent='Who clears '+threshold+' pp?';
    const high=Math.max(...d.segments.map(s=>s.delta),threshold);
    $('local-paths').innerHTML=d.segments.map((s,i)=>`<div class="assignment-row">
      <span>Group ${i+1}<small>${pct(s.baseline.rate)} → ${pct(s.current.rate)}</small></span>
      <b>${pp(s.delta,threshold)}</b><strong data-status="${d.statuses[i]}">${words[d.statuses[i]]}</strong>
      <i aria-hidden="true" style="--mark:${threshold/high*100}%;--share:${s.delta/high*100}%"></i>
    </div>`).join('')+'<div class="assignment-key">Vertical mark · '+threshold+' pp threshold</div>';
    $('local-explanation').textContent='Group 1 contributed 2.4 pp to the total, more than Group 2’s 1.6 pp. Only Group 2 meets the rate threshold and passes the adjusted interval check.';
    return;
  }
  // Only computed numbers and static labels enter the path markup.
  const path=(title,mid)=>`<div class="path"><h3>${title}</h3><div class="trip">
    <b>${pct(d.baseline)}</b><small>${pp(mid-d.baseline)}<i></i></small>
    <b>${pct(mid)}</b><small>${pp(d.current-mid)}<i></i></small><b>${pct(d.current)}</b>
  </div></div>`;
  $('local-paths').innerHTML=path('Change group mix, then rates',d.atOldRates)+
    path('Change rates, then group mix',d.atOldWeights);
  $('local-change').textContent='Two paths to '+pp(d.delta,threshold);
  const count=d.screen.filter(s=>s.flagged).length;
  const note=!d.sufficient?' An alert requires enough observations of both outcomes.':
    d.masked?' The total misses the alert, but '+count+(count===1?' group warrants':' groups warrant')+' review.':
    ' Values are rounded for display.';
  $('local-explanation').textContent='Averaging both orders gives '+pp(d.mix)+' from group mix and '+
    pp(d.within)+' from rates within groups.'+note;
}

export function mountLocal() {
  let version=0, packet, report, synthetic=false,assignment=false;
  const picker=$('claim-file'), result=$('local-result');
  const status=(text,error=false)=>{
    $('local-status').textContent=text;
    $('local-status').classList.toggle('error',error);
  };
  function clear(){
    version++;
    packet=report=null;
    $('local-resolution').replaceChildren();
    synthetic=assignment=false;
    picker.value='';
    $('local-guide').hidden=false;
    result.hidden=$('clear-local').hidden=true;
    result.removeAttribute('data-state');
    result.removeAttribute('data-version');
    for(const id of ['local-paths','local-rows','local-title','local-summary','local-change',
      'local-explanation','local-source','local-signal']) $(id).replaceChildren();
    $('local-table').tBodies[0].replaceChildren();
    document.querySelector('.local-rows').open=false;
    status('2–8 groups · Up to 32 KiB');
  }
  const rule=$('receiver-rule');
  rule.onchange=()=>{clear();status('Policy changed. Choose a report to check against it.');};
  function render(input,corrected=false){
    const review=verifyClaim(input);
    if(!review.valid)return status(review.error,true);
    if(rule.value==='4'&&(review.version!==2||input.threshold!==4)){
      clear();
      if(review.version!==2)return status('Policy conflict. Require a V2 assignment and a 4 pp threshold. Request V2 from the publisher.',true);
      const preview=verifyClaim({...input,threshold:4},{requireV2:true});
      const local={...input,threshold:4,claim:preview.correction};
      if(!preview.valid||!verifyClaim(local,{requireV2:true}).ok)return status('Unable to rebuild this claim at 4 pp.',true);
      $('local-guide').hidden=true;
      $('clear-local').hidden=false;
      policyPanel($('local-resolution'),{original:input,local,source:'Local JSON',
        confirmed:()=>status('4 pp copy checked locally. The original remains in policy conflict.',true)});
      return status('Policy conflict. Require a V2 assignment and a 4 pp threshold. '+
        (review.ok?'The original matches its own rule.':'The original also fails its own rule.'),true);
    }
    packet=input;
    report=review;
    const {checks,ok,balanced,arithmeticOK}=review;
    const totalOK=checks[0].pass;
    $('local-guide').hidden=true;
    result.hidden=$('clear-local').hidden=false;
    result.dataset.state=ok?'matched':'rejected';
    if(!corrected){
      assignment=input===wrongTarget;
      synthetic=input===sample||assignment;
    }
    const legacy=report.version===1;
    result.dataset.version=String(report.version);
    status((synthetic?'Synthetic example · ':'')+'V'+report.version+' · '+input.rows.length+' groups · '+input.threshold+' pp threshold');
    $('local-signal').textContent=(legacy?'Legacy V1 · No group assignment check':ok?'Consistent claim':'Mismatch detected')+' · '+
      checks.filter(c=>c.pass).length+'/'+checks.length+' checks passed';
    const wrongGroup=arithmeticOK&&report.assignmentOK===false;
    $('local-title').textContent=ok?(legacy?'The reported V1 fields match.':corrected?'The rebuilt claim matches.':'The claim matches the counts.'):
      wrongGroup?'Right numbers. Wrong group.':arithmeticOK?'The decision disagrees.':!totalOK?'The total disagrees.':
      balanced?'Right total. Wrong explanation.':'The split does not add up.';
    $('local-source').textContent='Source unverified · Local only';
    paths(review.computed,input.threshold,assignment);
    compare(review,input.claim,input.threshold);
    $('local-summary').textContent=legacy?'V1 checks arithmetic, the verdict and any supplied action code. It cannot verify who was assigned. Request V2 for group checks.':
      corrected?'Only the claim changed. Your counts and original file are untouched.':
      ok?'The calculation agrees with the supplied counts. Confirm coverage with the source before drawing conclusions.':
      wrongGroup?(assignment?'The report selected Group 1. The counts support Group 2. Correct the assignment without changing the numbers.':
        'The review order or group statuses disagree with the counts. Rows are numbered in file order.'):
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
  $('try-target').onclick=()=>{ clear(); render(wrongTarget); };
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
  return function switchView(local,demo=false){
    clear();
    document.body.classList.toggle('local-mode',local);
    $('local').hidden=!local;
    $(local?'local-link':'public-link').setAttribute('aria-current','page');
    $(local?'public-link':'local-link').removeAttribute('aria-current');
    window.scrollTo(0,0);
    if(local&&demo)render(wrongTarget);
  };
}
