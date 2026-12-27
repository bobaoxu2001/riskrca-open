import './shift.mjs';
import {detailURL,changes} from '../exchange/receipt.mjs';
import {setActionWindowPrompt} from '../runtime/action-transport.js';
import {requestAudit,bridgeURL} from './client.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
const signed=x=>(x>0?'+':'')+x.toLocaleString('en-US',{maximumFractionDigits:5});
const target=c=>c.targets.map(n=>'Q'+n).join(c.action==='REVIEW_SEGMENTS'?' + ':' → ')||'None';
let current,previous;
function state(name,title,message){
  $('status').dataset.state=name;
  $('status').replaceChildren(node('h2',title),node('p',message));
}
function link(receipt){
  const url='https://riskrca-open.vercel.app/exchange/';
  const direct=$('direct'),details=$('details');
  direct.removeAttribute('href');details.removeAttribute('href');
  if(!$('sample').validity.valid)return;
  direct.href=detailURL(url,{sample:$('sample').valueAsNumber,mode:$('mode').value,via:'Second Look',
    report:receipt?.result.report,outerId:receipt?.requestId});
  if(receipt)details.href=direct.href;
}
function reset(){
  link();
  $('proof').hidden=true;$('intro').hidden=false;
  $('receipt').textContent='';document.querySelector('details').open=false;
  state('ready','Ready to investigate','Connect to discover the tool for the selected report. No prior counts are reused.');
}
function display({state:outcome,packet,computed,expected,receipt}){
  if(outcome==='declined')return state('declined','Permission declined','No Dispatch report was requested.');
  if(outcome==='stopped')return state('stopped','Read stopped','The result was discarded. No automatic retry.');
  if(outcome==='timeout')return state('timeout','Request timed out','No report accepted. No automatic retry.');
  if(outcome==='read_failed')return state('failed','Read failed','No report accepted. No automatic retry.');
  const r=receipt.result;
  link(receipt);
  $('proof').hidden=false;$('intro').hidden=true;
  const reason=!r.policyOK?'Dispatch used '+packet.threshold+' pp. The 4 pp result is a local preview. Resolve the policy conflict before using it.':
    !computed.sufficient?'There are too few tickets for a reliable assignment. Hold for more evidence.':
    r.publisherOK?'The proposed flags and review order match the counts.':
    r.fieldOK?'The proposed targets carry review flags, but the counts support a different decision.':
    'The proposed assignment conflicts with the queue flags.';
  state('verified',r.publisherOK?'Report confirmed':!computed.sufficient?'Hold for more data':!r.policyOK?'Threshold conflict':'Assignment challenged',reason);
  $('proposal').textContent=target(packet.claim);$('expected').textContent=target(expected);
  $('delta').textContent=signed(expected.delta)+' pp';
  const body=document.querySelector('tbody');body.replaceChildren();
  computed.screen.forEach((q,i)=>{
    const tr=body.insertRow(),row=packet.rows[i];
    for(const value of ['Q'+(i+1),signed(q.delta)+' pp',signed(row.current.rejected-row.baseline.rejected),expected.statuses[i]])
      tr.insertCell().textContent=value;
  });
  $('explain').textContent='Dispatch '+r.sample+' · '+r.mode+' · '+packet.schema+
    '. Second Look reproduced the result from the returned counts. Source quality remains unverified.';
  if(previous?.sample===r.sample&&previous.mode===r.mode){
    const diff=changes(previous.packet,packet);
    $('explain').append(' New receipt · '+(diff.length?'changed '+diff.join(', '):'same counts, threshold and proposal as the last read')+'.');
  }
  previous=r.report;
  $('receipt').textContent=JSON.stringify(receipt,null,2);
}
setActionWindowPrompt(({url,signal})=>new Promise((resolve,reject)=>{
  if(url!==bridgeURL||signal.aborted){reject(new Error('Request unavailable.'));return;}
  state('available','RiskRCA tool found','Open the RiskRCA window to allow or decline one Dispatch read.');
  $('open').hidden=false;$('open').focus();
  signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  $('open').onclick=event=>{
    if(!event.isTrusted||signal.aborted||$('open').hidden)return;
    const popup=window.open(url,'_blank','popup,width=690,height=670');
    if(!popup){state('available','Window blocked','Allow this site to open a window and try again.');return;}
    $('open').hidden=true;
    state('waiting','Check the RiskRCA window','Review the caller, sample and destination before continuing.');
    resolve(popup);
  };
}));
$('form').oninput=reset;
$('stop').onclick=()=>current?.abort();
window.addEventListener('pagehide',()=>current?.abort());
$('form').onsubmit=async event=>{
  event.preventDefault();
  if(current)return;
  const controller=current=new AbortController();
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(150000)]);
  const sample=$('sample').valueAsNumber,mode=$('mode').value;
  reset();
  $('request-shift').disabled=$('connect').hidden=$('sample').disabled=$('mode').disabled=true;
  $('stop').hidden=false;
  state('finding','Finding RiskRCA’s tool…','Checking the published graph and its action catalog.');
  try{
    const result=await requestAudit({sample,mode,signal});
    signal.throwIfAborted();
    display(result);
  }catch(error){
    if(controller.signal.aborted)state('stopped','Request cancelled','No result accepted. No automatic retry.');
    else if(signal.aborted||error.name==='TimeoutError')state('timeout','Request timed out','No report accepted. No automatic retry.');
    else state('failed','No verified result',error.message);
  }finally{
    current=null;
    $('request-shift').disabled=$('connect').hidden=$('sample').disabled=$('mode').disabled=false;
    $('open').hidden=$('stop').hidden=true;$('open').onclick=null;
    if(matchMedia('(max-width:740px)').matches)$('status').scrollIntoView({block:'start'});
  }
};

link();
