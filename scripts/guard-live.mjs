// Run local inference in an isolated Chrome test of the live action bridges.
// Only synthetic notes from the frozen deployment are allowed. No API key.
import {startMLX} from './mission-mlx.mjs';
import {chromium,clientOrigin,serveSites,live} from '../tests/shift-sites.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const cases=JSON.parse(await readFile(new URL('../relay/briefs.json',import.meta.url)));
const model=await startMLX(process.argv[2]);
let browser;
try{
 browser=await chromium.launch({channel:'chrome'});
 const page=await browser.newPage({serviceWorkers:'block'});
 if(!live)await serveSites(page);
 const runs=[];let budget=0,turns;
 await page.exposeBinding('localRelay',async({frame},{messages,tools})=>{
   if(frame!==page.mainFrame()||frame.url()!==clientOrigin+'/relay/'||budget--<=0||
      !Array.isArray(messages)||!Array.isArray(tools)||JSON.stringify({messages,tools}).length>16000)throw Error('Invalid model request.');
   const r=await model.generate({messages,tools});
   turns.push({calls:r.calls,stop:r.calls.length?null:r.content,input:r.inputTokens,output:r.outputTokens});
   return r;
 });
 await page.goto(clientOrigin+'/relay/',{waitUntil:'domcontentloaded'});
 for(const [id,clarified] of [[1,false],[1,true],[20,false],[10,false],[14,false],[3,false],[3,true]]){
   const card=cases.find(c=>c.id===id);
   budget=4;turns=[];
   const result=await page.evaluate(async({card,clarified})=>{
      const {investigate}=await import('/relay/investigate.mjs');
      return investigate({card,arm:'hybrid',clarified,fields:clarified?['counts']:undefined,
        approval:{series:'support-shift-8',id:card.id,clarified,fields:clarified?['counts']:undefined},signal:AbortSignal.timeout(120000),
        generate:clarified?undefined:({messages,tools})=>window.localRelay({messages,tools})});
   },{card,clarified});
   budget=0;
   runs.push({turns,result});
   console.error(id,clarified,result.mode,result.answer,result.decision.action,result.decision.targets,
    result.receipts.map(r=>r.field));
 }

 assert.equal(runs[0].result.answer,'ASK');
 assert.equal(runs[0].result.receipts.length,0);
 for(const i of [1,2]){
   assert.deepEqual(runs[i].result.decision.targets,[2]);
   assert.equal(new Set(runs[i].result.receipts.map(r=>r.origin)).size,2);
 }
 assert(runs[3].result.held);
 assert.deepEqual(runs[4].result.decision.targets,[2]);
 assert.equal(runs[5].result.answer,'ASK');
 assert.equal(runs[5].result.receipts.length,0);
 assert.equal(runs[6].turns.length,0);
 assert.deepEqual(runs[6].result.receipts.map(r=>r.field),['counts','review']);
 console.log(JSON.stringify({live,model:model.model,runs},null,2));
}finally{await browser?.close();model.close();}
