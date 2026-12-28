import {setActionWindowPrompt} from '../../runtime/action-transport.js';
import {independent} from '../../records/site-actions.js';
import {bridgeURL,requestShift,validateShift} from '../shift-client.mjs';

const $=id=>document.getElementById(id);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const pp=value=>(value>0?'+':'')+value.toFixed(2)+' pp';
let current;
const initial=new URL(location.href).searchParams.get('case');
if(/^(?:[1-9]|[12][0-9]|3[01])$/.test(initial))$('shift').value=initial;
function show(state,title,message){
  const status=$('status');status.dataset.state=state;
  status.querySelector('h2').textContent=title;
  status.querySelector('p').textContent=message;
}
function reset(){
  $('intro').hidden=false;$('proof').hidden=true;$('receipt').textContent='';
  document.querySelector('details').open=false;
  show('ready','Ready to connect','Find the shift tool for this public case.');
}
const messages={
  declined:['Permission declined','No shift records were requested.'],
  withheld:['Decision kept private','The decision stayed in the RiskRCA window. Completed reads cannot be undone.'],
  stopped:['Request cancelled','No result accepted. Nothing will be retried.'],
  timeout:['Permission expired','No result accepted. Start again to make a new request.'],
  read_failed:['Check incomplete','The records could not be verified. No decision was accepted.']
};
async function render({state,receipt},signal){
  if(messages[state])return show(state,...messages[state]);
  const r=receipt.result;
  if(state==='checked'){
    const url=new URL('../../records/files/'+r.id+'-review.json',import.meta.url);
    const response=await fetch(url,{signal,credentials:'omit',cache:'no-store',redirect:'error'});
    if(!response.ok||response.url!==url.href)throw Error('Snapshot unavailable.');
    const local=await response.json();
    signal.throwIfAborted();
    validateShift(receipt,{id:r.id,requestId:receipt.requestId});
    if(local.field!=='review'||local.id!==r.id||local.series!==r.series||!same(local.version,r.versions))
      throw Error('The local snapshot does not match the returned shift.');
    const check=independent(local.value);
    if(check.status!=='complete'||!['targets','delta','changes','action'].every(k=>same(check[k],r[k])))
      throw Error('Second Look calculated a different decision. Wait for review.');
    const result=r.targets.length?'Review '+r.targets.map(i=>'Queue '+i).join(' → '):r.action.replaceAll('_',' ').toLowerCase();
    show(state,'Shift '+r.id+' · '+result,'Second Look reproduced the result from its own snapshot with the 4 pp rule. No ticket moved.');
    $('total').textContent=pp(r.delta);$('one').textContent=pp(r.changes[0]);$('two').textContent=pp(r.changes[1]);
  }else{
    show(state,'Shift '+r.id+' · Hold',state==='ask'?'Clarify the handover before requesting more records. No queue was assigned.':
      'The records are missing, incompatible or insufficient. Wait for corrected evidence. No queue was assigned.');
  }
  $('numbers').hidden=state!=='checked';
  $('reads').textContent='Routing · '+r.mode+'. Record reads · '+(r.reads.map(row=>row.field+' ('+row.stage+')').join(' → ')||'none')+'.';
  $('proof').hidden=false;$('intro').hidden=true;$('receipt').textContent=JSON.stringify(receipt,null,2);
}
setActionWindowPrompt(({url,signal})=>new Promise((resolve,reject)=>{
  if(url!==bridgeURL||signal.aborted)return reject(Error('Unavailable bridge.'));
  show('available','Shift tool found','Open RiskRCA for shift '+$('shift').value+'. Confirm the requesting site and the scope of the reads.');
  $('open').hidden=false;$('open').focus();
  signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  $('open').onclick=e=>{
    if(!e.isTrusted||signal.aborted||$('open').hidden)return;
    const popup=window.open(url,'_blank','popup,width=670,height=720');
    if(!popup)return show('available','Window blocked','Allow popups for this request and try again.');
    $('open').hidden=true;
    show('waiting','Review the RiskRCA window','Approve or decline the reads. Then choose whether to share the decision here.');
    resolve(popup);
  };
}));
$('stop').onclick=()=>current?.abort();
window.addEventListener('pagehide',()=>current?.abort());
$('shift').oninput=reset;
$('form').onsubmit=async e=>{
  e.preventDefault();
  if(current||!e.isTrusted)return;
  reset();
  const controller=current=new AbortController();
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(150000)]);
  $('shift').disabled=$('connect').hidden=true;$('stop').hidden=false;
  show('finding','Looking for the shift tool…','Checking RiskRCA’s graph and permissions.');
  try{
    const result=await requestShift({id:$('shift').valueAsNumber,signal});
    signal.throwIfAborted();
    await render(result,signal);
  }catch(error){
    if(controller.signal.aborted)show('stopped',...messages.stopped);
    else if(signal.aborted)show('timeout',...messages.timeout);
    else show('failed','No result accepted',error.message);
  }finally{
    $('open').onclick=null;$('open').hidden=$('stop').hidden=true;
    $('shift').disabled=$('connect').hidden=false;current=null;
    if(matchMedia('(max-width:740px)').matches)$('status').scrollIntoView({block:'start'});
  }
};
