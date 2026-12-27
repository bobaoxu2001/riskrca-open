import {makeReport,reports} from './site-actions.js';
const $=s=>document.querySelector(s), form=$('form'), params=new URLSearchParams(location.search);
const labels={
  proposal:'Volume priority', checked:'Rate priority',policy:'Different threshold',
  insufficient:'Small sample · hold',sparse:'Small sample · escalate',none:'Overall shift only',
  multiple:'Two queues · first order',rerank:'Two queues · reverse order',
  masked:'Offsetting changes',mix:'Different traffic mix',boundary:'Just below the cutoff',
  mixed:'Two equal contributions',quiet:'Small change'
};
for(const mode of reports)$('#mode').add(new Option(labels[mode],mode));
if(/^[1-9]\d{0,3}$/.test(params.get('sample')))$('#sample').value=params.get('sample');
if(reports.includes(params.get('mode')))$('#mode').value=params.get('mode');
const fmt=x=>x.toLocaleString('en-US',{maximumFractionDigits:3});
const signed=x=>(x>0?'+':'')+fmt(x);
function display(){
  const sample=$('#sample').valueAsNumber,mode=$('#mode').value;
  $('tbody').replaceChildren();
  $('#proposal').textContent=$('#threshold').textContent='';
  $('#description').textContent='Choose a whole number from 1 to 9,999.';
  $('#send').removeAttribute('href');
  $('#download').disabled=true;
  if(!form.checkValidity())return;
  const r=makeReport(sample,mode), c=r.claim;
  r.rows.forEach((row,i)=>{
    const tr=$('tbody').insertRow(), a=row.baseline, b=row.current;
    const label=document.createElement('th'),flag=document.createElement('small');
    flag.textContent=c.statuses[i];label.scope='row';label.textContent=row.name;
    label.append(flag);tr.append(label);
    for(const w of [a,b]){
      const cell=tr.insertCell(), detail=document.createElement('small');
      cell.textContent=fmt(100*w.rejected/w.n)+'%';
      detail.textContent=fmt(w.rejected)+' / '+fmt(w.n);cell.append(detail);
    }
    tr.insertCell().textContent=signed(b.rejected-a.rejected);
    tr.insertCell().textContent=signed(100*b.rejected/b.n-100*a.rejected/a.n)+' pp';
  });
  const targets=c.targets.map(i=>r.rows[i-1].name);
  $('#proposal').textContent='Proposed · '+(targets.join(c.action==='REVIEW_SEGMENTS'?' + ':' → ')||'No queue');
  $('#threshold').textContent='Total '+signed(c.delta)+' pp · Cutoff '+r.threshold+' pp';
  $('#description').textContent='Late replies / all tickets. The queue labels, threshold and review order come from Dispatch.';
  $('#send').href='https://riskrca-open.vercel.app/exchange/?sample='+sample+'&mode='+mode;
  $('#download').disabled=false;
  $('#download').onclick=()=>{
    const a=document.createElement('a');
    a.download='dispatch-'+sample+'-'+mode+'.json';
    a.href=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  };
}
form.onsubmit=e=>e.preventDefault();
form.oninput=display;display();
