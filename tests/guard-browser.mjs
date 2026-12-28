import {chromium,serveSites,clientOrigin,live} from './shift-sites.mjs';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
const browser=await chromium.launch({channel:'chrome'});
try{
 const p=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}});
 if(!live)await serveSites(p);
 const outside=[],errors=[];
 const snapshot=async name=>{
  if(!process.env.SHIFT_IMAGES)return;
  await mkdir(process.env.SHIFT_IMAGES,{recursive:true});
  await p.mouse.move(0,0);await p.screenshot({path:join(process.env.SHIFT_IMAGES,name+'.png')});
 };
 p.on('pageerror',e=>errors.push(e.message));
 p.on('request',req=>{if(new URL(req.url()).origin!==clientOrigin)outside.push(req.url())});
 const wait=async name=>{
  await p.waitForSelector('#decision[data-state="'+name+'"],#decision[data-state=error]',{timeout:live?75000:14000});
  assert.equal(await p.getAttribute('#decision','data-state'),name,await p.innerText('#decision'));
 };
 const go=async id=>{await p.selectOption('#case',String(id));await wait('ready')};
 await p.goto(clientOrigin+'/relay/?case=3',{waitUntil:'domcontentloaded',timeout:55000});
 await wait('ready');await p.evaluate(()=>document.fonts.ready);
 for(const [width,height] of [[320,640],[390,844]]){
  await p.setViewportSize({width,height});
  const pos=await p.locator('#start').boundingBox();
  assert(pos.y>0&&pos.height+pos.y<=height,'Permit below fold at '+width);
 }
 await snapshot('start-mobile');
 await p.click('#start');await wait('ask');assert.equal(outside.length,0);
 assert.deepEqual(await p.locator('#options input:checked').evaluateAll(cs=>cs.map(c=>c.value)),['counts']);
 await p.click('#clarify');await wait('done');
 await snapshot('recovery');
 const download=async()=>{
  const [d]=await Promise.all([p.waitForEvent('download'),p.click('#save')]);
  const packet=JSON.parse(await readFile(await d.path()));await d.delete();return packet;
 };
 const third=await download();
 assert.equal(third.priorTurns[0].answer,'ASK');assert.equal(third.mode,'reviewer selection');
 assert.deepEqual(third.receipts.map(r=>r.field),['counts','review']);
 await p.setViewportSize({width:1380,height:970});await go(14);
 await p.click('#start');await wait('done');
 const fourteen=await download();
 assert.equal(fourteen.guard.initial,'HOLD');
 assert.deepEqual(fourteen.guard.added,['counts','policy']);
 assert.deepEqual(fourteen.decision.targets,[2]);
 assert.deepEqual(fourteen.receipts.map(r=>r.field),['counts','policy','review']);
 assert.equal(new Set(fourteen.receipts.map(r=>r.requestId)).size,3);
 await p.evaluate(()=>scrollTo(0,0));await snapshot('guard');
 const current=outside.length;
 await p.check('#manual');await wait('ready');await p.click('#start');await wait('ask');
 assert.equal(outside.length,current);
 await snapshot('consent');
 await p.uncheck('#options input[value=policy]');await p.click('#clarify');await wait('hold');
 assert.equal(await p.locator('#receipts pre').count(),1);
 assert(!await p.isVisible('#save'));assert(!await p.isVisible('#return-shift'));
 await go(10);await p.click('#start');await wait('hold');
 assert(!await p.isVisible('#save'));
 assert.deepEqual(errors,[]);
 console.log('PASS 3: explicit scoped restart + original ASK, 14: automatic completion and deliberately partial read held, 10: missing evidence held, mobile action visible.');
}finally{await browser.close()}
