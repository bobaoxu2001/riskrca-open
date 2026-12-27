// Three browser origins, each with its own modules and the real action bridges.
// Offline requests are served from the checked-out site files via Playwright.
// --live is an explicit opt-in to exercise all three deployed sites.
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {extname} from 'node:path';
import assert from 'node:assert/strict';
import {serveOffline,clientOrigin as risk,publisherOrigin as publisher} from './exchange-offline.mjs';
const reviewer='https://riskrca-review.vercel.app',live=process.argv.includes('--live');
const root=new URL('../',import.meta.url);
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),fileURLToPath(new URL('../frontend/',root))]}));
const browser=await chromium.launch({channel:'chrome'});
try{
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1300,height:860}});
  if(!live){
    await serveOffline(context);
    const config=JSON.parse(await readFile(new URL('reviewer/vercel.json',root)));
    const types={'.mjs':'text/javascript','.js':'text/javascript','.json':'application/json',
      '.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.woff2':'font/woff2'};
    await context.route(reviewer+'/**',async route=>{
      const path=new URL(route.request().url()).pathname.slice(1);
      const file=path.endsWith('/')?path+'index.html':path;
      if(!/^[\w./-]+$/.test(file)||file.includes('..')||!types[extname(file)])return route.abort();
      const src=/^(runtime|fonts)\//.test(file)||file==='exchange/receipt.mjs'?file:'reviewer/'+file;
      const headers=Object.fromEntries(config.headers.filter(r=>['/(.*)','/request/(.*)'].includes(r.source))
        .flatMap(r=>r.headers.map(h=>[h.key,h.value])));
      await route.fulfill({contentType:types[extname(file)],body:await readFile(new URL(src,root)),headers});
    });
  }
  const errors=[],urls=[],seen=new Set();
  const reads=()=>urls.filter(url=>url.startsWith(publisher)).length;
  context.on('request',req=>urls.push(req.url()));
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  const page=await context.newPage();
  page.setDefaultTimeout(15000);
  const state=async tag=>{
    try{await page.waitForSelector('#status[data-state="'+tag+'"]',{timeout:15000});}
    catch{throw Error('Wanted '+tag+': '+await page.innerText('#status')+' '+errors.join(' '));}
  };
  const fit=async p=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.goto(reviewer+'/request/',{waitUntil:'networkidle'});
  assert(urls.every(u=>u.startsWith(reviewer+'/')));
  async function prepare(sample,mode){
    const before=reads();
    await page.fill('#sample',String(sample));await page.selectOption('#mode',mode);
    await page.click('#connect');await state('available');
    assert.equal(reads(),before);
  }
  async function open(sample,mode){
    const before=reads();
    await prepare(sample,mode);
    const started=context.waitForEvent('page');
    await page.click('#open');
    const popup=await started;
    await popup.waitForSelector('#dispatch-approve',{timeout:12000});
    assert.equal(popup.url(),risk+'/bridge/action-bridge.html');
    const consent=await popup.innerText('#dispatch-permission');
    assert(consent.includes(reviewer)&&consent.includes('Report '+sample+' · '+mode));
    assert.equal(reads(),before);
    await fit(popup);
    return popup;
  }
  await prepare(8127,'policy');await page.click('#stop');await state('stopped');
  assert.equal(reads(),0);
  let popup=await open(8127,'policy');
  await popup.evaluate(()=>document.querySelector('#dispatch-approve').click());
  assert.equal(reads(),0);
  await popup.click('#dispatch-decline');await state('declined');
  assert.equal(reads(),0);
  console.log('PASS · discovery, cancellation and trusted-click refusal · 0 Dispatch requests');
  const cases=[[731,'proposal'],[731,'policy'],[1277,'policy'],[6024,'sparse'],[8312,'checked'],[8314,'proposal']];
  for(const [sample,mode] of cases){
    if(mode==='sparse')await page.setViewportSize({width:350,height:780});
    const start=urls.length;
    popup=await open(sample,mode);
    await popup.click('#dispatch-approve');
    await state('verified');
    const outer=JSON.parse(await page.textContent('#receipt'));
    const {result}=outer;
    assert.equal(outer.action,risk+'/riskrca#audit_dispatch');
    assert.equal(result.threshold,4);assert.equal(result.sample,sample);assert.equal(result.mode,mode);
    assert.equal(result.production_action_authorized,false);
    assert.equal(result.publisherOK,mode==='checked');
    assert.equal(result.policyOK,mode!=='policy');
    assert.equal(result.report.origin,publisher);
    assert.equal(result.report.packet.production_action_authorized,false);
    assert.equal(result.report.tool,'website_fetch_report');
    for(const id of [outer.requestId,result.report.requestId]){
      assert(id&&!seen.has(id));seen.add(id);
    }
    const rows=result.report.packet.rows;
    const order=rows.flatMap((row,i)=>row.current.n>=100&&
      100*(row.current.rejected-row.baseline.rejected)>=4*row.current.n?[i+1]:[]);
    assert.deepEqual(result.expected.targets,order);
    if(mode==='sparse')assert.equal(result.expected.action,'GATHER_DATA');
    if(mode==='proposal')assert.deepEqual(result.failed,['targets','statuses']);
    const calls=urls.slice(start);
    for(const path of ['/agent-manifest.json','/links.json','/dispatch.network.json','/bridge/action-bridge.html'])
      assert.equal(calls.filter(url=>url===publisher+path).length,1);
    const link=await page.getAttribute('#direct','href');
    assert.equal(link,await page.getAttribute('#details','href'));
    const url=new URL(link);
    assert.equal(url.search,'?sample='+sample+'&mode='+mode);
    const binding=JSON.parse(decodeURIComponent(url.hash.slice(9)));
    assert.equal(binding.outerId,outer.requestId);
    assert.deepEqual(binding.report,result.report);
    if(mode==='policy'){
      const before=reads();
      const detail=await context.newPage();
      await detail.goto(link);
      await detail.waitForSelector('#continuity[data-state=linked]');
      assert.equal(await detail.inputValue('#sample'),String(sample));
      assert.equal(await detail.inputValue('#mode'),mode);
      assert((await detail.textContent('#continuity')).includes(outer.requestId));
      assert.deepEqual(JSON.parse(await detail.textContent('#receipt')),result.report);
      assert(await detail.isDisabled('#fix'));assert(await detail.isDisabled('#confirmPolicy'));
      assert.equal(reads(),before);await detail.close();
      console.log('PASS · Second Look direct detail retains both request IDs and exact packet · zero re-reads');
    }
    await page.click('summary');await fit(page);
    console.log('PASS',sample,mode,result.expected.action,order,outer.requestId,result.report.requestId);
  }
  if(!live){
    const beforeAttack=reads();
    const frameDenied=await page.evaluate(async url=>{
      const {ActionBridgeClient}=await import('../runtime/action-transport.js');
      const client=new ActionBridgeClient(url,'RiskRCA');
      try{
        await client.connect(false);
        await client.request('execute',{name:'audit_dispatch',requestId:'no-window',args:{sample:731,mode:'proposal'}});
        return false;
      }catch(e){return /confirmation window/.test(e.message);}
      finally{client.dispose();}
    },risk+'/bridge/action-bridge.html');
    assert(frameDenied);
    // A genuine top-level channel still cannot treat an argument as consent.
    const invalidWindow=context.waitForEvent('page');
    const bad=page.evaluate(async url=>{
      const {ActionBridgeClient,setActionWindowPrompt}=await import('../runtime/action-transport.js');
      setActionWindowPrompt(({url})=>window.open(url,'_blank','popup'));
      const client=new ActionBridgeClient(url,'RiskRCA');
      try{
        await client.connect(true);
        await client.request('execute',{name:'audit_dispatch',requestId:'bad-arguments',
          args:{sample:731,mode:'proposal',consent:true}});
        return false;
      }catch(e){return /Unexpected arguments.consent/.test(e.message);}
      finally{client.dispose();}
    },risk+'/bridge/action-bridge.html');
    await invalidWindow;
    assert(await bad);
    assert.equal(reads(),beforeAttack);
    await page.reload({waitUntil:'networkidle'});
    console.log('PASS · iframe execution and caller-supplied consent refused');
    const paused=publisher+'/agent-manifest.json';
    let release;
    const wait=new Promise(resolve=>{release=resolve;});
    await context.route(paused,async route=>{await wait;await route.abort().catch(()=>{});});
    popup=await open(7015,'proposal');
    const started=context.waitForEvent('request',r=>r.url()===paused);
    await popup.click('#dispatch-approve');await started;
    const before=reads();
    await popup.click('#dispatch-decline');await state('stopped');release();
    assert.equal(await page.textContent('#receipt'),'');assert.equal(reads(),before);
    console.log('PASS · stopped during publisher discovery, no receipt or retry');
  }
  assert.deepEqual(errors,[]);
  assert(urls.every(u=>[reviewer,risk,publisher].includes(new URL(u).origin)));
}finally{await browser.close();}
