import assert from 'node:assert/strict';
import {live,chromium,clientOrigin,serveSites} from './shift-sites.mjs';
const browser=await chromium.launch({channel:'chrome'});
try{
 const p=await browser.newPage({serviceWorkers:'block'});
 if(!live)await serveSites(p);
 p.on('pageerror',e=>console.log(e.message));p.on('console',e=>{if(e.type()==='error')console.log(e.text().slice(0,180))});
 await p.goto(clientOrigin+'/relay/');
 const result=await p.evaluate(async()=>{
   const {session}=await import('/relay/transport.mjs');
   const [first]=await (await fetch('/relay/briefs.json')).json();
   const s=session(first,{approved:true});
   for(const k of ['counts','periods','policy','review'])await s.read(k);
   return s.receipts;
 });
 assert.equal(new Set(result.map(r=>r.requestId)).size,4);
 assert.deepEqual(result[3].value.targets,[2]);
 console.log(JSON.stringify(result,null,2));
}finally{await browser.close()}
