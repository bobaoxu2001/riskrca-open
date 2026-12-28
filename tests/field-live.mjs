// Verify the production form and all six pairs of public sources. Never join a trial.
import {chromium,clientOrigin} from './shift-sites.mjs';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try{
 const p=await browser.newPage({serviceWorkers:'block'});
 const errors=[],outside=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('request',r=>{if(new URL(r.url()).origin!==clientOrigin)outside.push(r.url())});
 await p.goto(clientOrigin+'/field/',{waitUntil:'load',timeout:60000});
 await p.waitForSelector('#welcome h1');
 assert.equal(outside.length,0);
 const total=await p.evaluate(async()=>{
   const {readBoth}=await import('./protocol.mjs'),{cards}=await import('./cards.mjs');
   const ids=Object.keys(cards);
   for(const id of ids)await readBoth(Number(id),{consent:true,signal:AbortSignal.timeout(20000)});
   return ids.length;
 });
 assert.equal(total,6);assert.equal(outside.length,12);assert.deepEqual(errors,[]);
 console.log('Field exercise · 0 cross-site preloads · 6 source pairs checked · no enrollment or participant data.');
}finally{await browser.close()}
