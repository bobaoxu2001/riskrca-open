import {policyPanel} from '../exchange/receipt.mjs';
import {fromServiceExport} from './map.mjs';
import {auditReport} from '../exchange/audit.mjs';
const $=id=>document.getElementById(id);
let source,copy;
const sentence=(head,...body)=>{
  const nodes=[head,...body].map((v,i)=>{const n=document.createElement(i?'p':'h3');n.textContent=v;return n});
  $('result').replaceChildren(...nodes);
};
function clear(){
  source=copy=null;$('resolution').replaceChildren();
  $('original').textContent='Check the claim to see the mapping.';
  $('fix').disabled=$('save').disabled=$('save2').hidden=true;
  sentence('Prediction pending','Choose a team, then verify. Any change clears the previous result.');
}
for(const id of ['csv','queue','cutoff'])$(id).oninput=clear;
$('test').onclick=()=>{
  clear();
  try{
    const p=fromServiceExport($('csv').value,{assigned:+$('queue').value,threshold:+$('cutoff').value});
    const a=auditReport(p);
    if(!a.verification.valid)throw Error('The receiver could not validate this claim.');
    source=p;
    $('original').textContent=JSON.stringify(p,null,2);
    $('save').disabled=false;
    if(!a.policyOK){
      sentence('Confirm the cutoff','The sender used '+p.threshold+' pp. We require 4 pp. No automatic correction.',
        a.supplied.ok?'The sender’s claim fits its own rule.':'The sender’s claim also fails its own rule.');
      if(!auditReport(a.correction).ok)throw Error('Invalid 4 pp preview.');
      policyPanel($('resolution'),{original:p,local:a.correction,source:'Service CSV',
        confirmed:()=>sentence('Local copy ready','The 4 pp copy passed the checks. The original remains in conflict.')});
      return;
    }
    const q=a.correction.claim;
    const changes=p.rows.map(r=>r.name+'   '+(100*(r.current.rejected-r.baseline.rejected)/r.baseline.n).toLocaleString('en-US',{maximumFractionDigits:9,signDisplay:'always'})+' pp');
    sentence(a.ok?'Assignment verified':q.action==='GATHER_DATA'?'Hold for evidence':'Return for correction',
      ...changes, 'Review order · '+(q.targets.map(i=>'Queue '+i).join(' → ')||'No queue'), 'Required action · '+q.action.replaceAll('_',' ').toLowerCase(),
      a.ok?'All checks passed.':'Failed · '+a.verification.checks.filter(c=>!c.pass).map(c=>c.label).join(', '));
    $('fix').disabled=a.ok;
  }catch(error){sentence('Check the data',error.message)}
};
$('fix').onclick=()=>{
  if(!source)return;
  const a=auditReport(source);
  if(!a.policyOK||!a.correction||!auditReport(a.correction).ok)return;
  copy=a.correction;$('fix').disabled=true;$('save2').hidden=false;
  sentence('Checked copy ready','All checks passed. The original is intact.','Review order · '+(copy.claim.targets.map(i=>'Queue '+i).join(' → ')||'No queue'),'Required action · '+copy.claim.action.replaceAll('_',' ').toLowerCase());
};
function save(packet,name){
  if(!packet)return;
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(packet,null,2)],{type:'application/json'}));
  a.download='service-'+name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3500);
}
$('save').onclick=()=>save(source,'original');$('save2').onclick=()=>save(copy,'checked');
$('new').onclick=()=>{
  clear();
  const r=crypto.getRandomValues(new Uint16Array(7)),csv=['lane,window,handled,breaches'];
  for(let i=1;i<=2;i++){
    const n=(20+r[i]%77)*100,a=5+r[i+2]%21,b=a+r[i+4]%14;
    csv.push([i,'prior',n,Math.round(n*a/100)].join(','),[i,'recent',n,Math.round(n*b/100)].join(','));
  }
  $('csv').value=csv.join('\n');$('queue').value=String(1+r[0]%2);$('cutoff').value='4';
};
$('test').disabled=$('new').disabled=false;clear();
