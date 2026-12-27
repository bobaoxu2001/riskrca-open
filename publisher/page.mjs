import { makeReport } from './site-actions.js';
const $=s=>document.querySelector(s);
const form=$('form');
function display() {
  const sample=$('#sample').valueAsNumber, mode=$('#mode').value;
  $('tbody').replaceChildren();
  $('#proposal').textContent='';
  $('#send').removeAttribute('href');
  $('#download').disabled=true;
  if(!form.checkValidity())return;
  const r=makeReport(sample,mode);
  for(const row of r.rows) {
    const tr=$('tbody').insertRow(), a=row.baseline, b=row.current;
    for(const value of [row.name,a.rejected+' / '+a.n,b.rejected+' / '+b.n,
      '+'+(100*(b.rejected/b.n-a.rejected/a.n)).toFixed(1)+' pp'])tr.insertCell().textContent=value;
  }
  $('#proposal').textContent='Proposed first review · Queue '+r.claim.targets[0]+'  /  Total +'+r.claim.delta.toFixed(1)+' pp';
  $('#send').href='https://riskrca-open.vercel.app/exchange/?sample='+sample+'&mode='+mode;
  $('#download').disabled=false;
  $('#download').onclick=()=>{
    const a=document.createElement('a');
    a.download='dispatch-'+sample+'-'+mode+'.json';
    a.href=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));
    a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  };
}
form.onsubmit=e=>e.preventDefault();
form.oninput=display; display();
