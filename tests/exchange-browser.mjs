// Test the real cross-origin read in a clean Chromium context. Run only with
// --local (local client + deployed publisher) or --live (two production sites).
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {verifyClaim,parseClaim} from '../reviewer/claim.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),root,join(root,'../frontend/')]}));
const main=process.argv.includes('--live')?'https://riskrca-open.vercel.app':process.argv.includes('--local')?'http://127.0.0.1:8864':null;
assert(main,'Choose --local or --live.');
const publisher='https://riskrca-publisher.vercel.app';
const browser=await chromium.launch({channel:'chrome'});
try {
 const p=await browser.newPage({viewport:{width:1320,height:870}});
 const requests=[],errors=[],ids=new Set();
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,240));});
 p.on('request',req=>requests.push(req.url()));
 const click=sel=>p.locator(sel).click({timeout:4000});
 const overflow=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.goto(main+'/exchange/',{waitUntil:'networkidle'});
 assert(!requests.some(s=>s.startsWith(publisher)));
 for(const [sample,mode] of [[17,'proposal'],[18,'checked'],[9998,'proposal']]){
  if(sample===9998)await p.setViewportSize({width:375,height:820});
  await p.fill('#sample',String(sample));await p.selectOption('#mode',mode);
  await click('#connect');
  await p.waitForFunction(()=>document.querySelector('#stop').hidden,null,{timeout:30000});
  const title=await p.innerText('#state');
  assert(title.includes('first?'),title);
  const r=JSON.parse(await p.textContent('#receipt'));
  assert.equal(r.origin,publisher);assert.equal(r.sample,sample);assert.equal(r.mode,mode);
  assert(!ids.has(r.requestId));ids.add(r.requestId);
  await click('#audit');await overflow();
  if(mode==='proposal'){
    assert.match(await p.innerText('#verdict'),/Wrong team/);
    await click('#fix');
    assert.match(await p.innerText('#verdict'),/verified/);
  } else assert.match(await p.innerText('#verdict'),/matches/);
  const download=p.waitForEvent('download');await click('#save');
  const packet=parseClaim(await readFile(await (await download).path(),'utf8'));
  assert(verifyClaim(packet,{requireV2:true}).ok);
  assert.deepEqual(packet.rows,r.packet.rows);
  assert.equal(JSON.parse(await p.textContent('#receipt')).packet.claim.targets[0],r.packet.claim.targets[0]);
  await overflow();
  console.log('PASS',sample,mode,'rechecked',packet.claim.targets,'receipt',r.requestId);
 }
 assert.deepEqual(errors,[]);assert(requests.every(u=>[main,publisher,'null'].includes(new URL(u).origin)));
 await p.goto(publisher+'/');await overflow();await p.fill('#sample','18');
 assert.equal(await p.getAttribute('#send','href'),'https://riskrca-open.vercel.app/exchange/?sample=18&mode=proposal');
 console.log('PASS · isolated consent, publisher link, fresh receipts, corrected download, mobile fit');
} finally {await browser.close();}
