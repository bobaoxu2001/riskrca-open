import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {serveOffline,clientOrigin} from './exchange-offline.mjs';

const folder=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),folder,join(folder,'../frontend/')]}));
const browser=await chromium.launch(process.argv.includes('--chrome')?{channel:'chrome'}:{});
const {trials}=JSON.parse(readFileSync(join(folder,'data/inquiry-results.json')));
try{
  const p=await browser.newPage({serviceWorkers:'block',viewport:{width:1366,height:900}});
  await serveOffline(p);
  const calls=[],external=[],errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{
    const u=new URL(r.url());
    if(r.method()!=='GET'||u.origin!==clientOrigin)external.push(r.url());
    if(u.pathname.includes('evidence/')||u.pathname.includes('data/inquiry'))calls.push(u.pathname);
  });
  const wait=async mode=>{
    await p.waitForFunction(m=>[m,'error'].includes(document.getElementById('state').dataset.state),mode,{timeout:5500});
    assert.equal(await p.getAttribute('#state','data-state'),mode,await p.textContent('#state')+' '+errors);
  };
  const outcome=()=>p.textContent('#verdict');
  const sample=async id=>{await p.selectOption('#case',String(id));await wait('initial');};
  await p.goto(clientOrigin+'/inquiry/?case=25');
  await wait('initial');
  assert.equal(await p.inputValue('#case'),'25');
  assert.deepEqual(calls,[]);
  await p.click('#replay');await wait('replayed');
  assert.equal(await outcome(),'Review Queue 1, then Queue 2');
  assert.equal(await p.textContent('#path'),'Policy → Periods → Totals');
  assert.deepEqual(calls,['/data/inquiry-results.json','/inquiry/evidence/25-policy.json','/inquiry/evidence/25-periods.json','/inquiry/evidence/25-counts.json']);
  if(process.env.INQUIRY_CAPTURE)await p.screenshot({path:process.env.INQUIRY_CAPTURE});
  await sample(28);
  await p.click('#replay');await wait('replayed');
  assert.equal(await outcome(),'HOLD');assert.match(await p.textContent('#model'),/READY.*Rejected/);
  await p.click('#counts');await wait('manual');assert.equal(await outcome(),'Monitor only');
  await sample(1);await p.click('#counts');await wait('manual');assert.equal(await outcome(),'Review Queue 2');
  await sample(11);await p.click('#replay');await wait('replayed');
  assert.equal(await outcome(),'HOLD');assert.match(await p.textContent('#why'),/28 and 21/);
  assert.equal(await p.textContent('#path'),'Periods + Policy');
  await sample(13);await p.click('#counts');await wait('manual');
  assert.equal(await outcome(),'HOLD');assert.match(await p.textContent('#counts-value'),/Unavailable/);
  await sample(2);await p.click('#branch');await wait('branch');
  assert.equal(await p.textContent('#path'),'Periods');
  await p.click('#full');await wait('full');assert.equal(await p.textContent('#path'),'Totals → Periods → Policy');
  await sample(1);
  const url=clientOrigin+'/inquiry/evidence/1-counts.json';
  await p.route(url,r=>r.abort());
  await p.click('#counts');await wait('error');assert.equal(await outcome(),'HOLD');
  await p.unroute(url);
  await p.route(url,r=>r.fulfill({json:{name:'counts',id:2,value:[1000,1000,1000,1000]}}));
  await p.click('#counts');await wait('error');assert.equal(await outcome(),'HOLD');
  await p.unroute(url);
  await sample(25);await p.click('#replay');await p.click('#stop');await wait('cancelled');
  await p.waitForTimeout(400);await wait('cancelled');
  assert.equal(await outcome(),'HOLD');
  await p.locator('#compare summary').click();
  await p.locator('#cards tr').last().waitFor();
  assert.equal(await p.locator('#cards tr').count(),trials.length);
  await p.locator('#notes summary').click();
  await p.locator('#note-routes tr').last().waitFor();
  assert.equal(await p.locator('#note-scores tr').count(),3);
  await p.selectOption('#note-case','1');
  assert.match(await p.textContent('#note-routes'),/Rejected call/);
  await p.selectOption('#note-case','20');
  assert.match(await p.textContent('#note-key'),/clarification/);
  for(const width of [320,390,810,850,1024,1440]){
    await p.setViewportSize({width,height:760});
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  }
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  console.log('Inquiry: fresh per-document requests, true and false READY, missing files, manual recovery, stop and 320–1440 px passed.');
}finally{await browser.close();}
