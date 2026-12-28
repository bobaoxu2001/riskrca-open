import {live,chromium,clientOrigin,serveSites} from './shift-sites.mjs';
import {strict as assert} from 'node:assert';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
const browser=await chromium.launch({channel:'chrome'});
const dest=process.env.SHIFT_IMAGES;
try{
 const p=await browser.newPage({serviceWorkers:'block',viewport:{width:1380,height:970}});
 if(!live)await serveSites(p);
 const errors=[],requests=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(new URL(r.url()).origin!==clientOrigin)requests.push(r.url())});
 p.on('console',e=>{if(e.type()==='error')console.log(e.text().slice(0,135))});
 const snap=async(name)=>{
  await p.evaluate(async()=>{await document.fonts.ready;scrollTo(0,0)});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow');
  if(dest){await mkdir(dest,{recursive:true});await p.mouse.move(0,0);await p.screenshot({path:join(dest,name+'.png')})}
 };
 const state=async tag=>{
   await p.waitForSelector('#decision[data-state="'+tag+'"],#decision[data-state=error]',{timeout:live?85000:12000});
   assert.equal(await p.getAttribute('#decision','data-state'),tag,(await p.innerText('#decision'))+' · '+errors);
 };
 await p.goto(clientOrigin+'/relay/',{waitUntil:'domcontentloaded'});await state('ready');await snap('handover');
 assert.equal(requests.length,0);await p.click('#decline');await state('declined');assert.equal(requests.length,0);await p.click('#reset');
 await p.click('#start');await state('ask');assert.equal(requests.length,0);await snap('ask');
 await p.click('#clarify');await state('done');
 assert.equal(await p.innerText('#verdict'),'Review Queue 2');await snap('decision');
 const readProof=async()=> (await p.locator('#receipts pre').allTextContents()).map(s=>JSON.parse(s));
 const r=await readProof();
 assert.deepEqual(r.map(x=>x.field),['counts','review']);assert.equal(new Set(r.map(x=>x.origin)).size,2);
 assert.equal(new Set(r.map(x=>x.requestId)).size,2);assert.deepEqual(r[1].value.changes,[2,8]);
 console.log('PASS shift 1, decline and ASK made zero remote requests. Approved totals. Two independent tool receipts.',JSON.stringify(r));
 await p.click('#proofTitle');await p.locator('#receipts summary').first().click();
 await p.locator('#proof').scrollIntoViewIfNeeded();
 if(dest)await p.screenshot({path:join(dest,'receipts.png')});
 for(const width of [320,390,768,1024,1440]){
   await p.setViewportSize({width,height:910});await snap('decision-'+width);
 }
 await p.selectOption('#case','20');await state('ready');await p.click('#start');await state('done');
 const r2=await readProof();
 assert.deepEqual(r2.map(x=>x.field).sort(),['counts','policy','review']);await snap('shift20');
 console.log('PASS shift 20, two sources and independent confirmation',await p.innerText('#verdict'));
 if(!live){
   await p.selectOption('#case','10');await p.click('#start');await state('hold');assert(await p.isHidden('#save'));
   // Hold the response until Stop has been clicked, even on a very fast fixture.
   let release;
   const held=new Promise(resolve=>{release=resolve});
   const stall=async route=>{await held;await route.fallback().catch(()=>{});};
   const match='**/records/files/20-counts.json';
   await p.route(match,stall);await p.selectOption('#case','20');
   const requested=p.waitForRequest(match);
   await p.click('#start');await requested;
   await p.click('#stop');release();await p.unroute(match,stall);await state('stopped');
   assert(await p.isHidden('#save'));await p.click('#reset');
   await p.route('**/records/files/20-counts.json',async route=>{
    await route.fulfill({status:200,contentType:'application/json',json:{series:'support-shift-8',id:20,field:'counts',value:[10300,12360,10300,8240],version:1}});
   });
   await p.click('#start');await state('error');assert(await p.isHidden('#save'));
   console.log('PASS stale revision declined and cancellation made no decision');
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
