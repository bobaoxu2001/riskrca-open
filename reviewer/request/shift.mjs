import {independent} from '../records/site-actions.js';
const $=id=>document.getElementById(id);
const key='pending-shift-review',prefix='#shift-result=',allowed=[1,20,10];
function notify(state,message){
  const area=$('shift-result');
  area.dataset.state=state;area.hidden=false;area.textContent=message;
}
function same(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
$('request-shift').onclick=()=>{
  const id=Number($('shift-picker').value);
  if(!allowed.includes(id))return;
  try{
    const request=crypto.randomUUID();
    sessionStorage.setItem(key,JSON.stringify({request,id,expires:Date.now()+20*60*1000}));
    location.assign('https://riskrca-open.vercel.app/relay/?case='+id+'#second-look='+request);
  }catch{notify('rejected','This tab cannot save the request. Allow session storage to start a shift check.');}
};
$('shift-picker').onchange=()=>{$('shift-result').hidden=true;};
async function receive(){
  const hash=location.hash;
  if(!hash.startsWith(prefix))return;
  history.replaceState(null,'',location.pathname);
  try{
    const pending=JSON.parse(sessionStorage.getItem(key));
    if(!pending||!allowed.includes(pending.id)||!Number.isFinite(pending.expires)||pending.expires<Date.now()||
        typeof pending.request!=='string'||hash.length>3000)throw Error();
    const data=JSON.parse(decodeURIComponent(hash.slice(prefix.length)));
    if(data?.request!==pending.request||data.id!==pending.id)throw Error();
    sessionStorage.removeItem(key);
    const id=pending.id;
    $('shift-picker').value=String(id);
    $('shift-picker').disabled=true;
    notify('checking','Checking this tab’s request against the Second Look snapshot…');
    const url=new URL('../records/files/'+id+'-review.json',import.meta.url);
    const response=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error();
    const doc=await response.json();
    if(doc.id!==id||doc.field!=='review'||doc.series!=='support-shift-8')throw Error();
    const decision=independent(doc.value);
    if(decision.status!=='complete'||!same(data,{request:pending.request,id,series:doc.series,version:doc.version,facts:doc.value,decision}))throw Error();
    const target=decision.targets.length?'Queue '+decision.targets.join(' → Queue '):'Monitor only';
    const changes=decision.changes.map((v,i)=>'Q'+(i+1)+' '+(v>0?'+':'')+v.toLocaleString('en-US',{maximumFractionDigits:3})+' pp');
    notify('verified','Shift '+id+' · '+target+' confirmed. '+changes.join(', ')+'. Second Look recomputed the result from its own snapshot. This unsigned return cannot prove who sent it.');
  }catch{
    notify('rejected','Return rejected. The request is missing, expired, already used or inconsistent with the local snapshot. Start a new shift review.');
  }finally{$('shift-picker').disabled=false;}
}
receive();
