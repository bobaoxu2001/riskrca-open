import {reports,check,grade,size} from './challenge.mjs';
const $=id=>document.getElementById(id);
function el(tag,value,style){
  const node=document.createElement(tag);
  if(value!=null)node.textContent=value;
  if(style)node.className=style;
  return node;
}
const number=x=>x.toLocaleString('en-US',{maximumFractionDigits:3});
const signed=n=>(n>0?'+':'')+number(n);
const pct=w=>number(100*w.rejected/w.n)+'%';
const interval=q=>signed(q.ci[0])+' to '+signed(q.ci[1])+' pp';
const letter=i=>'ABC'[i];
const sum=(rows,period,key)=>rows.reduce((s,r)=>s+r[period][key],0);
const title=({targets,statuses})=>targets.length?'Review '+targets.map(n=>'Queue '+n).join(' → '):
  statuses.every(s=>s==='HOLD')?'Hold both queues':'Monitor both queues';
const selected=[false,false,false];
let round,items,revealed=false;
function explain({rows},r){
  const q=r.queues;
  if(!r.sufficient){
    const totals=['baseline','current'].map(t=>sum(rows,t,'rejected'));
    return 'Only '+Math.min(...totals)+' late replies in one period. The minimum is 10. Hold both queues for more data.';
  }
  if(r.targets.length===2){
    const [a,b]=r.targets;
    return 'Both qualify. Queue '+a+' contributes '+signed(q[a-1].contribution)+' pp, ahead of Queue '+b+' at '+signed(q[b-1].contribution)+' pp.';
  }
  if(r.targets.length===1){
    const i=r.targets[0],a=q[i-1],b=q[2-i];
    return 'Queue '+i+' qualifies at '+signed(a.delta)+' pp. Queue '+(3-i)+' rises '+signed(b.delta)+' pp'+
      (b.delta<4?', below 4 pp.':', but its adjusted interval of '+interval(b)+' includes zero.');
  }
  if(q.every(item=>item.delta>=4)){
    return 'Both rise 4 pp, but their adjusted lower bounds are '+signed(q[0].ci[0])+' and '+signed(q[1].ci[0])+' pp. Neither interval excludes zero.';
  }
  return 'The increases are '+signed(q[0].delta)+' and '+signed(q[1].delta)+' pp. Neither reaches 4 pp. Monitor both queues.';
}
function refresh(){
  const picked=selected.flatMap((v,i)=>v?[letter(i)]:[]);
  $('score').textContent=picked.length?'Selected '+picked.join(', '):'No reports selected. Check now to accept none.';
}
function table(report,result){
  const t=el('table'),head=t.createTHead().insertRow();
  t.setAttribute('aria-label',report.source+' late replies divided by all tickets');
  for(const field of ['Late / total','Before','Now','Change'])head.append(el('th',field));
  const body=t.createTBody();
  report.rows.forEach((r,i)=>{
    const tr=body.insertRow(),th=el('th','Q'+(i+1));th.scope='row';tr.append(th);
    for(const w of [r.baseline,r.current])tr.insertCell().append(el('b',pct(w)),el('small',number(w.rejected)+' / '+number(w.n)));
    tr.insertCell().append(el('b',signed(result.queues[i].delta)+' pp'));
  });
  return t;
}
function draw(checked){
  $('cards').replaceChildren();
  items.forEach((report,i)=>{
    const result=checked?checked.reviews[i]:check(report);
    const card=el('article',null,checked?(result.correct?'correct':'missed'):'');
    const top=el('div',null,'top'),chips=el('div',null,'chips');
    top.append(el('b','Report '+letter(i)),el('span',report.source));
    report.proposal.statuses.forEach((s,j)=>chips.append(el('span','Q'+(j+1)+' · '+s)));
    card.append(top,el('h2',title(report.proposal)),chips,table(report,result));
    const detail=el('details');
    detail.append(el('summary','Intervals and weights'));
    result.queues.forEach((q,j)=>{
      const weight=100*report.rows[j].current.n/sum(report.rows,'current','n');
      detail.append(el('p','Q'+(j+1)+' · '+number(weight)+'% of tickets · '+signed(q.contribution)+' pp contribution · adjusted interval '+interval(q)+'.'));
    });
    card.append(detail);
    if(checked){
      const summary=el('div',null,'explanation');
      summary.append(el('b',(result.correct?'Correct':'Missed')+' · '+(result.accepted?'Accept '+letter(i):'Return '+letter(i))),
        el('p',explain(report,result)));
      card.append(summary);
    }else{
      const button=el('button','Accept '+letter(i));
      button.id='accept-'+letter(i);button.setAttribute('aria-pressed','false');
      button.onclick=()=>{
        if(revealed)return;
        selected[i]=!selected[i];button.setAttribute('aria-pressed',String(selected[i]));
        card.classList.toggle('selected',selected[i]);button.textContent=(selected[i]?'✓ Accept ':'Accept ')+letter(i);
        refresh();
      };
      card.append(button);
    }
    $('cards').append(card);
  });
}
function fresh(){
  let id;
  do{id=1+crypto.getRandomValues(new Uint32Array(1))[0]%size;}while(id===round);
  return id;
}
function start(id){
  round=id;revealed=false;items=reports(round);selected.fill(false);
  const u=new URL(location.href);u.search='';u.hash='';u.searchParams.set('round',round);history.replaceState(null,'',u);
  $('round').textContent='Round '+round;
  $('check').hidden=$('check').disabled=false;
  $('next').hidden=true;$('copied').textContent='';$('link').hidden=true;
  draw();refresh();
}
$('check').onclick=()=>{
  if(revealed)return;
  revealed=true;
  const checked=grade(items,selected);
  const right=checked.reviews.flatMap((r,i)=>r.accepted?[letter(i)]:[]);
  draw(checked);
  $('score').replaceChildren(el('b',checked.correct+' of 3 decisions correct'),el('span',right.length?'Accept '+right.join(', ')+'.':'Return all three reports.'));
  $('check').hidden=$('trial').hidden=true;$('next').hidden=false;
  $('score').focus({preventScroll:true});
  if(matchMedia('(max-width:920px)').matches)$('cards').scrollIntoView({block:'start'});
};
$('next').onclick=()=>{
  start(fresh());
  window.scrollTo({top:0});
  $('accept-A').focus({preventScroll:true});
};
$('copy').onclick=async()=>{
  const url=location.href;
  try{
    await navigator.clipboard.writeText(url);
    if(url===location.href)$('copied').textContent='Copied';
  }catch{
    if(url===location.href){$('link').hidden=false;$('link').value=url;$('link').select();}
  }
};
const raw=new URL(location.href).searchParams.get('round');
start(/^\d{1,4}$/.test(raw)&&Number(raw)>=1&&Number(raw)<=size?Number(raw):fresh());
