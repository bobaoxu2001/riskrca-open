// --offline loads both sites from disk. --local and --live need the public
// publisher. Only --live uses the public receiver as well.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {verifyClaim,parseClaim} from '../reviewer/claim.mjs';
import {makeReport} from '../publisher/site-actions.js';
import {auditReport,modes} from '../exchange/audit.mjs';
import {serveOffline,clientOrigin,publisherOrigin as publisher} from './exchange-offline.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),root,join(root,'../frontend/')]}));
const offline=process.argv.includes('--offline');
const main=offline||process.argv.includes('--live')?clientOrigin:process.argv.includes('--local')?'http://127.0.0.1:8864':null;
assert(main,'Choose --offline, --local or --live.');
const browser=await chromium.launch({channel:'chrome'});
try {
  const p=await browser.newPage({viewport:{width:1320,height:870},serviceWorkers:'block'});
  if(offline)await serveOffline(p);
  const requests=[],errors=[],ids=new Set();
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,240));});
  p.on('request',req=>requests.push(req.url()));
  const click=sel=>p.locator(sel).click({timeout:6000});
  const overflow=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  // Keep rapid batches under five downloads per second even on fast CI hosts.
  // Synchronize on the actual download event and validate the saved bytes.
  let nextDownload=0;
  const download=async (sel,filename)=>{
    const remaining=nextDownload-performance.now();
    if(remaining>0)await delay(remaining);
    const [file]=await Promise.all([p.waitForEvent('download'),click(sel)]);
    nextDownload=performance.now()+220;
    if(filename)assert.equal(file.suggestedFilename(),filename);
    return parseClaim(await readFile(await file.path(),'utf8'),{requireV2:true});
  };
  await p.goto(main+'/exchange/',{waitUntil:'networkidle'});
  assert(!requests.some(s=>s.startsWith(publisher)));
  assert.deepEqual(await p.locator('#mode option').evaluateAll(ns=>ns.map(n=>n.value).sort()),[...modes].sort());
  assert.equal(await p.inputValue('#sample'),'17');assert.equal(await p.inputValue('#mode'),'proposal');
  const cases=offline?modes.map(mode=>[17,mode]):[[17,'proposal'],[18,'checked'],[17,'policy'],[17,'sparse'],[17,'boundary']];
  cases.push([9998,'proposal']);
  for(const [sample,mode] of cases){
    if(mode==='policy')await p.setViewportSize({width:768,height:960});
    if(mode==='sparse')await p.setViewportSize({width:375,height:820});
    if(sample===9998)await p.setViewportSize({width:320,height:720});
    await p.fill('#sample',String(sample));await p.selectOption('#mode',mode);
    assert(await p.isHidden('#report'));assert.equal(await p.textContent('#receipt'),'');
    await click('#connect');
    await p.waitForFunction(()=>document.querySelector('#stop').hidden,null,{timeout:30000});
    const title=await p.innerText('#state');
    assert(await p.isVisible('#audit'),title);assert(await p.isHidden('#checks'));
    const r=JSON.parse(await p.textContent('#receipt'));
    assert.equal(r.origin,publisher);assert.equal(r.sample,sample);assert.equal(r.mode,mode);
    assert(!ids.has(r.requestId));ids.add(r.requestId);
    const expected=auditReport(r.packet);assert.equal(expected.fieldOK,true);
    await click('#audit');await overflow();
    assert.equal(await p.getAttribute('#fieldCheck','data-state'),'pass');
    assert.equal(await p.getAttribute('#measuredCheck','data-state'),expected.measuredOK?'pass':'fail');
    if(sample===17&&mode==='proposal'){
      assert.match(await p.innerText('#verdict'),/Wrong team/);
      assert.match(await p.innerText('tbody'),/\+444[\s\S]*\+3 pp[\s\S]*\+407[\s\S]*\+11 pp/);
      assert.match(await p.innerText('#explain'),/Workload.*Queue 1.*Queue 2/);
      assert.deepEqual(await download('#save'),r.packet);
    }
    if(mode==='policy')assert.match(await p.innerText('#state'),/3 pp.*4 pp/);
    if(mode==='sparse')assert.match(await p.innerText('#verdict'),/Hold/);
    if(mode==='boundary')assert.match(await p.innerText('#numbers'),/3\.995 pp/);
    if(!expected.policyOK){
      assert(await p.isDisabled('#fix'));assert(await p.isHidden('#fix'));
      assert(await p.isDisabled('#confirmPolicy'));assert.equal(await p.locator('#localCopy').count(),0);
      assert.deepEqual(await download('#save'),r.packet);
      await click('#acceptPolicy');await click('#confirmPolicy');await overflow();
      assert.match(await p.innerText('#verdict'),/Local copy/);
      assert.equal(await p.getAttribute('#measuredCheck','data-state'),'fail');
      assert.deepEqual(JSON.parse(await p.textContent('#receipt')),r);
      assert.deepEqual(await download('#save'),r.packet);
    }else if(!expected.ok){
      await click('#fix');
      assert.match(await p.innerText('#verdict'),/verified/);
      assert.equal(await p.getAttribute('#measuredCheck','data-state'),'pass');
    }else{
      assert.match(await p.innerText('#verdict'),/matches/);
      assert(await p.isHidden('#fix'));
    }
    const packet=await download(expected.policyOK?'#save':'#localCopy');
    assert(verifyClaim(packet,{requireV2:true}).ok);
    assert.deepEqual(packet,expected.correction);
    assert.equal(packet.production_action_authorized,false);
    assert.deepEqual(JSON.parse(await p.textContent('#receipt')),r);
    await click('#math summary');await click('#report details:last-child summary');await overflow();
    console.log('PASS',sample,mode,'rechecked',packet.claim.targets,'receipt',r.requestId);
  }
  await p.goto(publisher+'/');await overflow();await p.fill('#sample','18');
  assert.equal(await p.getAttribute('#send','href'),clientOrigin+'/exchange/?sample=18&mode=proposal');
  await p.fill('#sample','17');
  for(const mode of (offline?modes:['proposal','checked','policy'])){
    await p.selectOption('#mode',mode);await overflow();
    const href=await p.getAttribute('#send','href');
    assert.equal(href,clientOrigin+'/exchange/?sample=17&mode='+mode);
    const packet=await download('#download',`dispatch-17-${mode}.json`);
    assert.deepEqual(packet,makeReport(17,mode));
    console.log('PASS publisher export',mode);
    assert.equal(auditReport(packet).ok,!['proposal','rerank','policy','sparse'].includes(mode));
  }
  await p.fill('#sample','0');assert(await p.isDisabled('#download'));assert.equal(await p.getAttribute('#send','href'),null);
  const before=requests.filter(url=>url.startsWith(publisher)).length;
  await p.goto(main+'/exchange/?sample=9876&mode=policy',{waitUntil:'networkidle'});
  assert.equal(await p.inputValue('#sample'),'9876');assert.equal(await p.inputValue('#mode'),'policy');
  assert.equal(requests.filter(url=>url.startsWith(publisher)).length,before);
  assert.deepEqual(errors,[]);assert(requests.every(u=>[main,publisher,'null'].includes(new URL(u).origin)));
  console.log('PASS · isolated consent, publisher links, fresh receipts, corrected downloads, mobile fit');
} finally {await browser.close();}
