import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {chromium,serveSites,live,clientOrigin} from './shift-sites.mjs';

const review='https://riskrca-review.vercel.app',start=review+'/request/connect/';
const browser=await chromium.launch({channel:'chrome'});
const root=new URL('../',import.meta.url);
async function reviewerFiles(page){
  await serveSites(page);
  const config=JSON.parse(await readFile(new URL('reviewer/vercel.json',root)));
  await page.route(review+'/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.startsWith('/records/')||path==='/claim.mjs')return route.fallback();
    if(path.includes('..')||!/^\/[\w.\/-]*$/.test(path))return route.abort();
    const headers=Object.fromEntries(config.headers.filter(h=>h.source===path||
      h.source.endsWith('(.*)')&&path.startsWith(h.source.slice(0,-4))).flatMap(h=>h.headers.map(v=>[v.key,v.value])));
    const local=/^\/(runtime|fonts)\//.test(path)||path==='/exchange/receipt.mjs';
    const file=(local?'':'reviewer')+path+(path.endsWith('/')?'index.html':'');
    const contentType={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.woff2':'font/woff2','.css':'text/css','.svg':'image/svg+xml'}[extname(file)];
    await route.fulfill({body:await readFile(new URL(file.replace(/^\//,''),root)),contentType,headers});
  });
}
try{
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1220,height:900}});
  const publisher='https://riskrca-publisher.vercel.app';
  const urls=[],outside=[],errors=[];
  if(!live)await reviewerFiles(ctx);
  await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(![review,clientOrigin,publisher].includes(u.origin)){
      outside.push(u.origin);return r.abort();
    }
    return r.fallback();
  });
  ctx.on('request',request=>urls.push(request.url()));
  ctx.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));
  const records=()=>urls.filter(u=>u.includes('/records/files/')).length;
  const page=await ctx.newPage();
  const state=async name=>{
    try{await page.waitForSelector('#status[data-state="'+name+'"]',{timeout:live?30000:7500});}
    catch{throw Error('Wanted '+name+', got '+await page.innerText('#status')+' '+errors.join(' '));}
  };
  const fit=async p=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const prepare=async id=>{
    await page.fill('#shift',String(id));await page.click('#connect');await state('available');
  };
  const open=async id=>{
    const before=records();
    await prepare(id);
    const next=ctx.waitForEvent('page');
    await page.click('#open');
    const popup=await next;
    await popup.waitForSelector('#shift-approve');
    assert.equal(popup.url(),clientOrigin+'/bridge/action-bridge.html');
    const label=await popup.innerText('#shift-permission');
    assert(label.includes(review)&&label.includes('shift '+id+'?'));
    assert.equal(before,records());
    await fit(popup);
    return popup;
  };
  const allow=async popup=>{
    await popup.click('#shift-approve');
    try{await popup.waitForSelector('#shift-share',{timeout:live?45000:9000});}
    catch{throw Error('Failed to get share dialog: '+await page.innerText('#status')+' '+errors.join(' '));}
    assert((await popup.innerText('#shift-permission')).includes(review));
    assert.equal(await page.getAttribute('#status','data-state'),'waiting');
    assert.equal(await page.textContent('#receipt'),'');
  };
  await page.goto(start,{waitUntil:'networkidle'});
  assert(urls.every(u=>u.startsWith(review+'/')));
  await prepare(4);await page.click('#stop');await state('stopped');
  let popup=await open(4);
  await popup.evaluate(()=>document.getElementById('shift-approve').click());
  assert.equal(records(),0);
  await popup.click('#shift-decline');await state('declined');
  assert.equal(records(),0);
  assert(!urls.some(u=>u.startsWith(publisher)||u.includes('/records/agent-manifest.json')));
  popup=await open(4);
  await allow(popup);
  await popup.evaluate(()=>document.getElementById('shift-share').click());
  assert.equal(await page.getAttribute('#status','data-state'),'waiting');
  await popup.click('#shift-decline');await state('withheld');
  assert.equal(await page.textContent('#receipt'),'');
  console.log('PASS · separate discovery, trusted read permission and explicit decision release');
  const unique=new Set();
  for(const [id,end] of [[2,'checked'],[4,'hold'],[1,'ask'],[20,'checked']]){
    const before=records();
    popup=await open(id);await allow(popup);
    await popup.click('#shift-share');await state(end);
    const receipt=JSON.parse(await page.textContent('#receipt')),r=receipt.result;
    assert.equal(receipt.action,clientOrigin+'/riskrca#investigate_shift');
    assert.equal(r.id,id);assert.equal(r.recipient,review);assert.equal(r.requestId,receipt.requestId);
    assert.equal(r.production_action_authorized,false);
    assert.equal(r.outcome,end.toUpperCase());
    assert(!['note','cache','history','late','counts','observations'].some(key=>Object.hasOwn(r,key)));
    for(const token of [receipt.requestId,r.receiptId,...r.reads.map(row=>row.requestId)]){
      assert(token&&!unique.has(token));unique.add(token);
    }
    if(id===1)assert.equal(records(),before);
    if(end==='checked')assert.deepEqual(r.targets,[2]);
    else assert.deepEqual(r.targets,[]);
    if(id===4)assert.deepEqual(r.reads.map(s=>s.field),['periods']);
    const checked=await page.evaluate(async receipt=>{
      const {validateShift}=await import('../shift-client.mjs');
      const {requestId,result:{id}}=receipt;
      const mutations=[
        r=>r.id=id+1,r=>r.recipient=location.origin+'/other',r=>r.expiresAt=Date.now()-1,
        r=>r.requestId=crypto.randomUUID()+':0',r=>r.production_action_authorized=true,
        r=>r.extra=true,r=>r.reads.push({field:'unknown'}),r=>r.targets=[3],
      ];
      return mutations.every(change=>{
        const copy=structuredClone(receipt);change(copy.result);
        try{validateShift(copy,{id,requestId});return false;}catch{return true;}
      });
    },receipt);
    assert(checked,'A mismatched, expired or malformed receipt was accepted.');
    await page.setViewportSize({width:320,height:900});await fit(page);
    await page.setViewportSize({width:1220,height:900});
    console.log('PASS ·',id,end,'·',r.reads.map(s=>s.field).join(',')||'no reads','· validation and mobile width');
  }
  if(!live){
    popup=await open(4);
    const before=records();
    await popup.evaluate(()=>{const now=Date.now();Date.now=()=>now+111000;});
    await popup.click('#shift-approve');await state('timeout');assert.equal(records(),before);
    popup=await open(4);await allow(popup);
    await popup.evaluate(()=>{const now=Date.now();Date.now=()=>now+111000;});
    await popup.click('#shift-share');await state('timeout');assert.equal(await page.textContent('#receipt'),'');
    popup=await open(2);await page.click('#stop');await state('stopped');
    await page.route(review+'/records/files/2-review.json',route=>route.fulfill({json:{id:4}}));
    popup=await open(2);await allow(popup);await popup.click('#shift-share');await state('failed');
    assert.match(await page.innerText('#status'),/snapshot does not match/);
    assert.equal(await page.textContent('#receipt'),'');
    await page.unroute(review+'/records/files/2-review.json');
    console.log('PASS · expiry before reads and sharing, active cancellation, independent snapshot mismatch');
  }
  if(!live){
    // A fourth, isolated origin, fulfilled only from disk. It has the public
    // caller module and the upstream runtime, no reviewer implementation.
    const external='https://portable.invalid';
    await ctx.route(external+'/**',async route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Portable test</title>'});
      const file=path==='/request/shift-client.mjs'?'reviewer'+path:
        /^\/runtime\/(?:generated\/)?[\w.-]+\.m?js$/.test(path)?path.slice(1):null;
      if(!file)return route.abort();
      await route.fulfill({contentType:'text/javascript',body:await readFile(new URL(file,root))});
    });
    const bare=await ctx.newPage();
    await bare.goto(external+'/');
    const before=records();
    assert(await bare.evaluate(async()=>{
      const {requestShift,bridgeURL}=await import('./request/shift-client.mjs');
      const {ActionBridgeClient}=await import('./runtime/action-transport.js');
      for(const id of [-1,32,1.5,'4']){
        try{await requestShift({id});return false;}catch(e){if(!e.message.includes('integer'))return false;}
      }
      const client=new ActionBridgeClient(bridgeURL,'Test');
      try{
        await client.connect(false);
        await client.request('execute',{name:'investigate_shift',requestId:'no-window',args:{id:4}});
        return false;
      }catch(e){return /confirmation window/.test(e.message);}
      finally{client.dispose();}
    }));
    assert.equal(records(),before);
    const run=bare.evaluate(async()=> (await import('./request/shift-client.mjs')).requestShift({id:4}));
    const opening=ctx.waitForEvent('page');
    await bare.getByRole('button',{name:'Open action site'}).click();
    popup=await opening;
    await popup.waitForSelector('#shift-approve');
    assert((await popup.innerText('#shift-permission')).includes(external));
    await popup.click('#shift-approve');await popup.click('#shift-share');
    const result=await run;
    assert.equal(result.state,'hold');assert.equal(result.receipt.result.recipient,external);
    await bare.close();
    console.log('PASS · independent offline caller · runtime and kit only · iframe refused, shift 4 returned HOLD');

    const local=await ctx.newPage();
    await local.goto(clientOrigin+'/');
    await local.waitForFunction(()=>window.__nsweb?.engine&&document.querySelector('#turnEvidence'));
    for(const [id,expected] of [[1,'declined'],[4,'withheld'],[1,'ask'],[4,'hold'],[2,'checked']]){
      const turn=local.evaluate(async id=>{
        const {engine}=window.__nsweb,old=engine.top.llm;
        let first=true;
        try{
          engine.top.llm={async chat(){
            if(!first)return {content:'Take Queue 93.',toolCalls:[]};
            first=false;return {content:'',toolCalls:[{id:'shift',type:'function',function:{
              name:'website_investigate_shift',arguments:JSON.stringify({id})}}]};
          }};
          await engine.runTurn('Investigate one public support shift.');
        }finally{engine.top.llm=old;}
      },id);
      if(expected==='declined')await local.click('#shift-decline');
      else{
        await local.click('#shift-approve');await local.waitForSelector('#shift-share');
        await local.click(expected==='withheld'?'#shift-decline':'#shift-share');
      }
      await turn;
      const note=await local.innerText('#turnEvidence');
      assert.equal(await local.getAttribute('#turnEvidence .shift-receipt','data-state'),expected,note);
      assert.doesNotMatch(note,/Queue 93|No confirmed case read|Run agents/);
      if(expected==='checked')assert.match(note,/Queue 2/);
    }
    await local.close();
    console.log('PASS · local chat reports approval, refusal, clarification, hold and confirmed queue from actual receipts');
  }
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
  assert.equal(await page.locator('iframe').count(),0);
  for(const path of ['/agent-manifest.json','/riskrca.network.json','/links.json','/bridge/action-bridge.html'])
    assert(urls.includes(clientOrigin+path));
  console.log('PASS ·',live?'public':'offline','three-origin browser · no provider or outside calls');
}finally{await browser.close();}
