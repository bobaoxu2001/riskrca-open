import {verifyClaim} from './validator.mjs';
import {readReport,publishers} from './peer.mjs';
const $=s=>document.querySelector(s), params=new URLSearchParams(location.search);
const input=$('#sample'), mode=$('#mode'), select=$('#settings');
const origin=publishers.dispatch;
$('#publisher').href=origin;
$('#publisher').textContent=new URL(origin).host;
if(/^[1-9]\d{0,3}$/.test(params.get('sample')))input.value=params.get('sample');
if(params.get('mode')==='checked')mode.value='checked';
let result,packet,controller;
const node=(tag,txt)=>{const e=document.createElement(tag);e.textContent=txt;return e;};
function state(title,details,status=''){
  const heading=node('h2',title);heading.id='verdict';
  $('#state').replaceChildren(heading,node('p',details));
  $('#state').className=status;
}
function reset(){
  controller?.abort();controller=null;result=packet=null;
  $('#report').hidden=true;$('#intro').hidden=false;
  $('#receipt').textContent='';$('tbody').replaceChildren();$('#numbers').replaceChildren();
  $('details').open=false;$('#stop').hidden=true;$('#connect').disabled=false;
  state('Ready to check the assignment','Connect to fetch the selected report. No previous counts are reused.');
}
select.oninput=reset;
$('#another').onclick=()=>{input.value=1+(Number(input.value||0)+Math.floor(Math.random()*9997))%9999; reset();};
$('#stop').onclick=reset;
function target(c){return c.targets.map(i=>packet.rows[i-1].name).join(', ')||'No queue';}
const pp=x=>(x>0?'+':'')+x.toFixed(2)+' pp';
function scores(report){
  const box=$('#numbers');box.replaceChildren();
  for(const [label,value] of [['Reported change',pp(result.packet.claim.delta)],['Proposed',target(result.packet.claim)],['Rebuilt',report?target(report.correction):'Pending']]){
    const tile=node('div','');tile.append(node('span',label),node('strong',value));box.append(tile);
  }
}
function check(corrected=false){
  const r=verifyClaim(packet,{requireV2:true});
  if(!r.valid){reset();state('Cannot check this report','The submitted file does not match the required contract.','hold');return;}
  scores(r);
  r.computed.screen.forEach((g,i)=>{
    const cell=$('tbody').rows[i].cells[3];
    cell.replaceChildren(node('b',pp(g.delta)),node('small',r.computed.statuses[i]));
    cell.className=g.flagged?'alert':'';
  });
  const onlyTarget=r.checks.every(c=>c.pass||c.id==='targets');
  state(r.ok?(corrected?'Corrected assignment verified':'The assignment matches'):
    onlyTarget?'Right total. Wrong team.':'Claim rejected',
    r.ok?(corrected?'The original receipt is unchanged. Save a corrected copy for human review.':'The proposed review matches the counts and the group screen.'):
    onlyTarget?'The total checks out. Review '+target(r.correction)+' first, not '+target(packet.claim)+'.':
    'Failed checks · '+r.checks.filter(c=>!c.pass).map(c=>c.label).join(', '),r.ok?'ok':'hold');
  $('#explain').textContent='A group must meet the 4 pp threshold and clear the adjusted interval and sample checks. The first review goes to the eligible queue with the largest contribution in the direction of the shift.';
  $('#audit').hidden=true;$('#fix').hidden=r.ok;
  $('#fix').onclick=()=>{packet={...packet,claim:r.correction};check(true);};
}
select.onsubmit=async e=>{
  e.preventDefault();reset();
  const current=controller=new AbortController();
  $('#connect').disabled=true;$('#stop').hidden=false;$('#intro').hidden=true;
  state('Reading public counts…','Discovering the agent network and requesting one read.');
  try{
    const read=await readReport({consent:true,sample:input.valueAsNumber,mode:mode.value,signal:current.signal});
    if(current!==controller)return;
    result=read;packet=structuredClone(read.packet);
    state('Review '+target(packet.claim)+' first?','The publisher returned a proposed assignment. Check it against the counts.');
    $('#report').hidden=false;$('#fix').hidden=true;$('#audit').hidden=false;
    scores();
    for(const row of packet.rows){
      const tr=$('tbody').insertRow();
      tr.insertCell().textContent=row.name;
      for(const k of ['baseline','current']){
        const {rejected,n}=row[k],cell=tr.insertCell();
        cell.append(node('b',(100*rejected/n).toFixed(1)+'%'),node('small',rejected+' / '+n));
      }
      tr.insertCell().textContent='—';
    }
    $('#explain').textContent='Late replies / all tickets. The publisher uses the generic “rejected” field for late replies.';
    $('#receipt').textContent=JSON.stringify(read,null,2);
    if(matchMedia('(max-width: 760px)').matches)$('#state').scrollIntoView({block:'start'});
  }catch(error){
    if(current!==controller)return;
    reset();state('Read stopped',error.name==='TimeoutError'?'The publisher did not respond in time. Try a new read.':error.message,'hold');
  }finally{if(current===controller){$('#connect').disabled=false;$('#stop').hidden=true;controller=null;}}
};
$('#audit').onclick=()=>check();
$('#save').onclick=()=>{
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(packet,null,2)],{type:'application/json'}));
  link.download='dispatch-'+result.sample+(packet.claim===undefined?'':JSON.stringify(result.packet.claim)!==JSON.stringify(packet.claim)?'-corrected':'')+'.json';
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2500);
};
