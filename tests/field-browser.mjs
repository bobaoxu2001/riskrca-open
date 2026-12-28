// Isolated technical QA only. No live mode, participant data, persisted results
// or external requests. Destroy the temporary browser with any QA downloads.
import {chromium,clientOrigin} from './shift-sites.mjs';
import {serveOffline} from './exchange-offline.mjs';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {origins,limit} from '../field/protocol.mjs';
const root=new URL('../',import.meta.url);
const browser=await chromium.launch({channel:'chrome'});
try{
 const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1330,height:850}});
 await serveOffline(ctx);
 const errors=[],requests=[];
 ctx.on('request',r=>{requests.push(r.url());if(r.method()!=='GET')errors.push('Unexpected non-GET');});
 ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
 const config=JSON.parse(await readFile(new URL('reviewer/vercel.json',root)));
 const headers=Object.fromEntries(config.headers.filter(h=>['/(.*)','/field/(.*)'].includes(h.source)).flatMap(h=>h.headers.map(o=>[o.key,o.value])));
 await ctx.route(origins.rules+'/field/**',async route=>{
   const path=new URL(route.request().url()).pathname.replace(/\/$/,'/index.html');
   if(!/^\/field\/[\w-]+\.(json|mjs|css|html)$/.test(path))return route.abort();
   const contentType={json:'application/json',mjs:'text/javascript',css:'text/css',html:'text/html'}[path.split('.').pop()];
   await route.fulfill({body:await readFile(new URL('reviewer'+path,root)),headers,contentType});
 });
 const p=await ctx.newPage();p.setDefaultTimeout(8000);
 const fits=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const begin=async order=>{
   await p.goto(clientOrigin+'/field/#'+order);
   await p.check('#consent');await p.click('#begin button');
 };
 const reads=()=>requests.filter(s=>Object.values(origins).includes(new URL(s).origin)).length;
 await begin('B');assert.equal(reads(),0);await p.click('#start');assert.equal(reads(),0);
 await p.click('#sync');await p.waitForSelector('#status strong');assert.equal(reads(),2);
 await p.setViewportSize({width:340,height:800});await fits();
 assert(await p.isDisabled('#q1'));assert.equal(await p.locator('#status strong').count(),2);
 await p.click('#exit');assert(await p.isHidden('#download'));
 console.log('PASS | isolated QA | zero contact before approval, two cross-site GETs, discard, mobile fit');
 // Reset the local context before the six-card QA run.
 await p.reload();await begin('A');
 await p.setViewportSize({width:1280,height:820});
 const distinct=new Set();
 for(let i=0;i<6;i++){
   await p.click('#start');const shift=Number((await p.innerText('.bar b')).match(/\d+/)[0]);
   distinct.add(shift);
   const codes=[];
   if(i<3){
     for(const kind of ['totals','rules']){
       const [src]=await Promise.all([ctx.waitForEvent('page'),p.click('#'+kind)]);
       await src.waitForSelector('dd');
       assert((await src.innerText('h1')).includes('Shift '+shift));
       const values=await src.locator('dd').allTextContents();codes.push(await src.innerText('#code'));
       if(kind==='totals'){await p.fill('#q1',values[0]);await p.fill('#q2',values[1]);}
       else{await p.fill('#days',values[0]);await p.selectOption('#policy',values[1]);}
       await src.close();
     }
   }else{
     await p.click('#sync');await p.waitForSelector('#status strong');
     codes.push(...await p.locator('#status strong').allTextContents());
   }
   assert.equal(codes.length,2);await p.fill('#dc',codes[0]);await p.fill('#sc',codes[1]);
   await p.check('[value=HOLD]');await p.click('#send');
 }
 assert.equal(distinct.size,6);
 const [file]=await Promise.all([p.waitForEvent('download'),p.click('#download')]);
 const packet=JSON.parse(await readFile(await file.path(),'utf8'));await file.delete();
 assert.equal(packet.rows.length,6);assert.equal(packet.order,'A');
 assert(packet.rows.slice(0,3).every(r=>r.edited.length===4&&r.opened.length===2&&r.read==='manual'));
 assert(packet.rows.slice(3).every(r=>!r.edited.length&&!r.opened.length&&r.read==='ok'));
 assert(packet.rows.every(r=>!r.timeout&&r.ms<=limit&&r.answer.decision==='HOLD'));
 console.log('PASS | six UI checks using technical inputs, both public record layouts, isolated export removed');
 await p.reload();
 await p.clock.install();await begin('B');await p.click('#start');
 await p.clock.fastForward(limit+1000);
 assert.match(await p.innerText('#screen'),/Time expired/);
 await p.click('#start');
 await ctx.route(origins.rules+'/field/*.json',r=>r.abort());
 await p.click('#sync');await p.waitForSelector('#links');
 assert.match(await p.innerText('#status'),/No import accepted/);
 assert.equal(await p.inputValue('#q1'),'');assert(await p.isEnabled('#q1'));
 await p.click('#exit');
 console.log('PASS | timeout advances the sheet, one unavailable source yields no partial import');
 assert.deepEqual(errors,[]);
 assert(requests.every(s=>[clientOrigin,...Object.values(origins),'null'].includes(new URL(s).origin)));
}finally{await browser.close()}
