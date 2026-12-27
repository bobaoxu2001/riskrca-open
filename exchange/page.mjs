import {auditReport,modes,threshold} from './audit.mjs';
import {readReport,publishers} from './peer.mjs';
const $=s=>document.querySelector(s), params=new URLSearchParams(location.search);
const input=$('#sample'), mode=$('#mode'), select=$('#settings');
$('#publisher').href=publishers.dispatch;
$('#publisher').textContent=new URL(publishers.dispatch).host;
if(/^[1-9]\d{0,3}$/.test(params.get('sample')))input.value=params.get('sample');
if(modes.includes(params.get('mode')))mode.value=params.get('mode');
let result,packet,controller,corrected=false;
const node=(tag,txt)=>{const e=document.createElement(tag);e.textContent=txt;return e;};
const number=(x,digits=3)=>x.toLocaleString('en-US',{maximumFractionDigits:digits});
const signed=x=>(x>0?'+':'')+number(x);
const pp=x=>signed(x)+' pp';
function state(title,details,status=''){
  const heading=node('h2',title);heading.id='verdict';
  $('#state').replaceChildren(heading,node('p',details));
  $('#state').className=status;
}
function focusResult(){
  $('#state').focus({preventScroll:true});
  if(matchMedia('(max-width: 760px)').matches)$('#state').scrollIntoView({block:'start'});
}
function reset(){
  controller?.abort();controller=null;result=packet=null;corrected=false;
  $('#report').hidden=true;$('#intro').hidden=false;
  $('#receipt').textContent='';$('tbody').replaceChildren();$('#numbers').replaceChildren();
  $('#math').hidden=$('#checks').hidden=true;
  $('#report').querySelectorAll('details').forEach(d=>{d.open=false;});
  $('#stop').hidden=true;$('#connect').disabled=false;
  state('Ready to check the assignment','Connect to fetch the selected report. No previous counts are reused.');
}
select.oninput=reset;
$('#another').onclick=()=>{
  const old=input.validity.valid?input.valueAsNumber:0;
  input.value=1+(old+Math.floor(Math.random()*9998))%9999;reset();
};
$('#stop').onclick=()=>{reset();$('#connect').focus();};
function target(c){return c.targets.map(i=>packet.rows[i-1].name).join(c.action==='REVIEW_SEGMENTS'?' + ':' → ')||'No queue';}
function scores(report){
  const box=$('#numbers');box.replaceChildren();
  for(const [label,value] of [['Reported change',pp(packet.claim.delta)],[corrected?'Local copy':'Proposed',target(packet.claim)],
    ['Your '+threshold+' pp rule',report?target(report.correction.claim):'Pending']]){
    const tile=node('div','');tile.append(node('span',label),node('strong',value));box.append(tile);
    if(value.length>12)tile.className='long';
  }
}
function counts(report){
  const body=$('tbody');body.replaceChildren();
  packet.rows.forEach((row,i)=>{
    const q=report?.queues[i], tr=body.insertRow();
    const label=node('th',row.name);label.scope='row';tr.append(label);
    const status=packet.claim.statuses[i];
    const tag=node('small',q&&q.status!==status?status+' → '+q.status:status);
    tag.className=q&&q.status!==status?'changed':'';
    label.append(tag);
    for(const k of ['baseline','current']){
      const {rejected,n}=row[k],cell=tr.insertCell();
      cell.append(node('b',number(100*rejected/n)+'%'),node('small',number(rejected)+' / '+number(n)));
    }
    tr.insertCell().textContent=q?signed(q.lateChange):'—';
    const rate=tr.insertCell();rate.textContent=q?pp(q.delta):'—';
    if(q?.flagged)rate.className='alert';
  });
}
function mark(id,label,pass){
  const el=$(id);
  el.dataset.state=pass?'pass':'fail';
  const title=node('span',label);
  title.append(node('small',id==='#fieldCheck'?(packet.claim.targets.length?'Targets vs. review flags':'No targets to compare'):'Rebuilt from ticket counts'));
  el.replaceChildren(title,node('strong',pass?'PASS':'FAIL'));
}
function explain(a){
  const d=a.verification.computed;
  if(!d.sufficient)return 'Too few tickets for a decision. Keep both queues on hold and collect more evidence.';
  if(d.masked)return 'The overall change of '+pp(d.delta)+' misses the alert rule. Review the individually flagged queues separately.';
  if(!d.material)return 'The overall and individual changes do not clear the alert rule. Continue monitoring.';
  if(d.action==='CHECK_MIX')return 'Changing queue shares contribute '+pp(d.mix)+'. Check traffic mix before assigning a queue review.';
  if(!d.targets.length)return 'The overall rate shift is supported. Neither queue clears its adjusted interval and sample checks. Review the aggregate first.';
  const first=a.queues[d.targets[0]-1];
  const busiest=a.queues.reduce((left,right)=>left.lateChange>right.lateChange?left:right);
  if(first!==busiest&&busiest.lateChange>first.lateChange&&first.lateChange>=0)
    return 'Workload points to '+busiest.name+' ('+signed(busiest.lateChange)+' extra late replies). Your rate rule selects '+first.name+' ('+pp(first.delta)+').';
  if(d.targets.length>1)return 'Both queues qualify. '+first.name+' contributes more to the rate change ('+pp(first.contribution)+'), so review it first.';
  return first.name+' clears the cutoff and the adjusted interval check. Review that queue first.';
}
function calculations(a){
  const d=a.verification.computed, box=$('#calculation');
  const band=ci=>ci.map(x=>signed(x)).join(' to ')+' pp';
  box.replaceChildren(node('p','Submitted threshold '+packet.threshold+' pp · receiver threshold '+threshold+' pp. '+
    (a.policyOK?'The thresholds agree.':'The thresholds differ. The receiver rule takes precedence.')),
    node('p','Field check · '+(packet.claim.targets.length
      ? 'Each target must carry a REVIEW flag. This test ignores counts, missing targets and priority.'
      : 'No targets were submitted. The field check has nothing to compare.')),
    node('p','Count check · Mix '+pp(d.mix)+' and within-queue rates '+pp(d.within)+' give '+pp(d.delta)+'. Overall 95% interval '+band(d.ci)+'.'),
    ...a.queues.map(q=>node('p',q.name+' · '+pp(q.delta)+' · adjusted interval '+band(q.ci)+' · '+q.status+
      '. Contribution from its rate change '+pp(q.contribution)+'.')),
    node('p','Receiver action · '+d.action+'. Late replies use the event field “rejected” in this file. Intervals are rounded for display.'));
}
function check(){
  const a=auditReport(packet);
  if(!a.verification.valid){reset();state('Cannot check this report','The submitted file does not match the required contract.','hold');return;}
  const d=a.verification.computed,c=a.correction.claim;
  scores(a);counts(a);calculations(a);
  $('#math').hidden=$('#checks').hidden=false;
  mark('#fieldCheck','Field check',a.fieldOK);
  mark('#measuredCheck','Count check',a.measuredOK);
  if(a.ok){
    state(corrected?'Corrected assignment verified':'The assignment matches',
      corrected?'The local copy now matches your policy. The original receipt is unchanged.':
      'The submitted decision, flags and review order agree with the counts and your policy.','ok');
  }else if(!a.policyOK){
    state('Different rules. Different queues.',
      'Dispatch used '+packet.threshold+' pp. Your rule requires '+threshold+' pp. '+(a.supplied.ok?'The report fits its own threshold.':'Its own checks also fail.'),'hold');
  }else if(!d.sufficient){
    state('Hold the assignment','A review flag and a target can agree even when there are too few tickets.','hold');
  }else if(!a.verification.arithmeticOK){
    state('The numbers do not reconcile','Rebuild the report before reviewing an assignment.','hold');
  }else if(c.targets.length===1&&packet.claim.targets.length===1&&c.targets[0]!==packet.claim.targets[0]){
    state('Right total. Wrong team.',a.fieldOK?'Both fields point to '+target(packet.claim)+'. Only '+target(c)+' clears your rate rule.':
      'The publisher’s target conflicts with its own flag. The counts support '+target(c)+'.','hold');
  }else if(a.verification.checks.every(v=>v.pass||v.id==='targets')){
    state('Check the review order','The flags agree with the counts. The proposed priority differs from your rule.','hold');
  }else state('The decision conflicts with the counts','Review the flags and the recommended action before proceeding.','hold');
  $('#explain').textContent=explain(a);
  $('#audit').hidden=true;$('#fix').hidden=a.ok;
  $('#fix').onclick=()=>{packet=a.correction;corrected=true;check();};
  $('#save').textContent=corrected?'Save corrected copy ↓':'Save claim ↓';
  focusResult();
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
    const title=packet.claim.targets.length===1?'Review '+target(packet.claim)+' first?':
      packet.claim.targets.length?'Does this review order hold up?':'Should the queues stay unassigned?';
    state(title,'Dispatch used a '+packet.threshold+' pp threshold. Check its labels and proposed assignment against the counts.');
    $('#report').hidden=false;$('#fix').hidden=true;$('#audit').hidden=false;
    $('#save').textContent='Save claim ↓';
    scores();counts();
    $('#explain').textContent='The table shows late replies / all tickets. The flags come from Dispatch.';
    $('#receipt').textContent=JSON.stringify(read,null,2);
    focusResult();
  }catch(error){
    if(current!==controller)return;
    reset();state('Read stopped',error.name==='TimeoutError'?'The publisher did not respond in time. Try a new read.':error.message,'hold');
    focusResult();
  }finally{if(current===controller){$('#connect').disabled=false;$('#stop').hidden=true;controller=null;}}
};
$('#audit').onclick=()=>check();
$('#save').onclick=()=>{
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(packet,null,2)],{type:'application/json'}));
  link.download='dispatch-'+result.sample+(corrected?'-corrected':'')+'.json';
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2500);
};

// Wait for the graph and submit handler before accepting a first click.
$('#connect').disabled=false;
$('#another').disabled=false;
