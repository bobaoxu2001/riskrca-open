import {makeClaim} from './connector.mjs';
const $=id=>document.getElementById(id);
const form=$('form');
function render(){
 const [a,b,c,d,e,f]=[...form.querySelectorAll('input')].map(i=>i.valueAsNumber);
 const options={queues:[[a,b,c],[d,e,f]],assigned:Number($('target').value)};
 try{
  const report=makeClaim(options);
  $('claim').textContent='Report · '+(report.claim.delta>0?'+':'')+report.claim.delta+' pp overall · Flag and assign Queue '+options.assigned+' · Threshold 4 pp';
  $('code').textContent="import {makeClaim} from './connector.mjs';\n// Each row is [tickets per period, late before, late now].\nconst packet = makeClaim({\n  queues: "+JSON.stringify(options.queues)+",\n  assigned: "+options.assigned+"\n});\nconsole.log(JSON.stringify(packet));";
  $('exportPacket').disabled=false;
  return report;
 }catch(error){
  $('claim').textContent=error.message;
  $('code').textContent='Fix the counts above to build an example.';
  $('exportPacket').disabled=true;
 }
}
form.oninput=render;
form.onsubmit=e=>{
 e.preventDefault();const packet=render();if(!packet)return;
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([JSON.stringify(packet,null,2)],{type:'application/json'}));
 a.download='queue-report-'+packet.claim.targets[0]+'.json';
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
};
render();
