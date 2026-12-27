// V8 regression of the V7 review. The model's tool choice and reply are
// scripted. All receipts, checks, permission dialogs and bridges are real.
// Both origins are served from disk. No provider or external server is used.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {serveOffline,clientOrigin as home,publisherOrigin as publisher} from './exchange-offline.mjs';
import {auditReport} from '../exchange/audit.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),fileURLToPath(new URL('../../frontend/',import.meta.url))]}));
const browser=await chromium.launch({channel:'chrome'});
try{
  const context=await browser.newContext({serviceWorkers:'block'});
  await serveOffline(context);
  const requests=[],errors=[];
  context.on('request',req=>requests.push(req.url()));
  context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)));
  const reads=()=>requests.filter(s=>s.startsWith(publisher)).length;
  const page=await context.newPage();
  page.setDefaultTimeout(15000);
  const text=selector=>page.innerText(selector);
  const download=async selector=>{
    const [file]=await Promise.all([page.waitForEvent('download'),page.click(selector)]);
    return JSON.parse(await readFile(await file.path(),'utf8'));
  };
  const receipt=async()=>JSON.parse(await page.textContent('#receipt'));
  const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.clock.install();
  await page.goto(home+'/');
  await page.waitForFunction(()=>window.__nsweb?.engine&&document.querySelector('#turnEvidence'));
  function turn(sample=731,mode='proposal'){
    return page.evaluate(async({sample,mode})=>{
      const {engine}=window.__nsweb,prior=engine.top.llm;
      let receipt,round=0;
      try{
        engine.top.llm={async chat({messages}){
          const tools=messages.filter(m=>m.role==='tool');
          if(!round++)return {content:'',toolCalls:[{id:'test-one',type:'function',function:{
            name:'website_audit_dispatch',arguments:JSON.stringify({sample,mode})}}]};
          receipt=JSON.parse(tools.at(-1).content);
          // Intentionally unsupported prose must never become evidence.
          return {content:'Verified Queue 93',toolCalls:[]};
        }};
        await engine.runTurn('Check the Dispatch receipt for this report.');
        return receipt;
      }finally{engine.top.llm=prior;}
    },{sample,mode});
  }
  async function outcome(promise,state){
    const outer=await promise;
    const note=await text('#turnEvidence');
    assert.equal(await page.getAttribute('#turnEvidence .dispatch-receipt','data-state'),state,note);
    assert.doesNotMatch(note,/No confirmed case read|Run agents|Queue 93/);
    assert.equal(outer.status,'succeeded');assert.equal(outer.result.production_action_authorized,false);
    if(state!=='verified'){
      assert.equal(outer.result.reason,state);assert.equal(outer.result.ok,false);
      assert.equal(await page.locator('#turnEvidence a').count(),0);
    }
    console.log('PASS | chat |',note.replace(/\s+/g,' '));
    return outer;
  }
  let pending=turn();
  await page.click('#dispatch-approve');
  const outer=await outcome(pending,'verified');
  assert.deepEqual(outer.result.expected.targets,[2]);
  assert.match(await text('#turnEvidence'),/731.*proposal.*4 pp.*Queue 2/);
  const before=reads();
  const [detail]=await Promise.all([context.waitForEvent('page'),page.click('#turnEvidence a')]);
  await detail.waitForSelector('#continuity[data-state=linked]');
  assert.deepEqual(JSON.parse(await detail.textContent('#receipt')),outer.result.report);
  assert((await detail.textContent('#continuity')).includes(outer.requestId));
  assert.equal(reads(),before);await detail.close();
  pending=turn(732,'checked');await page.click('#dispatch-decline');await outcome(pending,'declined');
  pending=turn(733,'policy');await page.waitForSelector('#dispatch-approve');
  await page.clock.fastForward(60001);await outcome(pending,'timeout');
  assert.equal(reads(),before);
  const path=publisher+'/agent-manifest.json';
  let release;
  const blocked=new Promise(resolve=>{release=resolve;});
  await context.route(path,async route=>{await blocked;await route.abort().catch(()=>{});});
  const started=context.waitForEvent('request',r=>r.url()===path);
  pending=turn(734,'proposal');await page.click('#dispatch-approve');await started;
  await page.click('#dispatch-decline');await outcome(pending,'stopped');
  release();
  pending=turn(735,'checked');await page.click('#dispatch-approve');await outcome(pending,'read_failed');
  await context.unroute(path);
  pending=turn(731,'policy');await page.click('#dispatch-approve');await outcome(pending,'verified');
  assert.match(await text('#turnEvidence'),/Policy conflict.*3 pp.*4 pp/);

  await page.goto(home+'/compare/');
  await page.click('#connect');await page.waitForSelector('#receipts');await page.click('#reveal');
  const original=JSON.parse(await page.locator('#proof pre').last().textContent());
  assert.equal(original.mode,'policy');assert.equal(original.sample,17);
  const firstReads=reads();
  await page.click('#cards article.policy a');
  await page.waitForSelector('#continuity[data-state=linked]');
  assert.match(await text('#continuity'),/Dispatch 17.*policy.*riskrca.claim.v2/);
  assert.deepEqual(await receipt(),original);assert.equal(reads(),firstReads);
  assert(await page.isDisabled('#fix'));assert(await page.isDisabled('#confirmPolicy'));
  assert.equal(await page.locator('#localCopy').count(),0);
  const linked=page.url();
  await page.setViewportSize({width:320,height:780});await fits();
  await page.check('#acceptPolicy');await page.click('#confirmPolicy');await fits();
  const record=await download('#policyRecord');
  assert.equal(record.decision,'local_copy_only');assert.equal(record.publisher_confirmed,false);
  assert.equal(record.production_action_authorized,false);
  assert.equal(record.sender_threshold_pp,3);assert.equal(record.receiver_threshold_pp,4);
  assert.deepEqual(record.original,original.packet);assert.deepEqual(record.receipt.report,original);
  assert.deepEqual(record.local,auditReport(original.packet).correction);
  assert.deepEqual(record.local.claim.targets,[2]);
  assert.equal(reads(),firstReads);
  await page.click('#connect');await page.waitForSelector('#continuity[data-state=same]');
  assert.equal(await page.locator('#policyRecord').count(),0);
  assert.notEqual((await receipt()).requestId,original.requestId);
  assert.deepEqual((await receipt()).packet,original.packet);
  assert((await page.textContent('#continuity')).includes(original.requestId));
  await page.click('#audit');assert(await page.isDisabled('#confirmPolicy'));
  console.log('PASS | Compare C → preserved original | policy blocked | 4 pp local copy | fresh ID, same counts and claim');

  // The link is unsigned. Change a count, cutoff and proposal in the copied
  // snapshot to check that an independent read visibly identifies all drift.
  const changed=new URL(linked);
  const value=JSON.parse(decodeURIComponent(changed.hash.slice(9)));
  value.report.packet.rows[0].current.rejected--;
  value.report.packet.threshold=2;
  value.report.packet.claim.delta=2;
  changed.hash='receipt='+encodeURIComponent(JSON.stringify(value));
  await page.goto(changed.href);
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#receipt').textContent||'null')?.packet.threshold===2);
  await page.waitForSelector('#continuity[data-state=linked]');
  await page.click('#connect');await page.waitForSelector('#continuity[data-state=changed]');
  assert.match(await text('#continuity'),/counts, threshold, proposal/);
  const accepted=await receipt();
  assert.deepEqual(accepted.packet,original.packet);
  let resume;
  const pause=new Promise(resolve=>{resume=resolve;});
  await context.route(path,async route=>{await pause;await route.abort().catch(()=>{});});
  await page.click('#connect');await page.click('#stop');await page.waitForSelector('#readStatus[data-state=stopped]');
  assert.deepEqual(await receipt(),accepted);
  resume();await context.unroute(path);
  await page.goto(linked.replace('sample=17','sample=19'));
  await page.waitForSelector('#readStatus[data-state=failed]');
  assert(await page.isHidden('#report'));assert.equal(await page.textContent('#receipt'),'');
  console.log('PASS | fresh read detects changed counts, policy and proposal | cancellation retains last receipt | mismatched link refused');
  const csv=['lane,window,handled,breaches',...original.packet.rows.flatMap((row,i)=>
    ['prior','recent'].map((window,j)=>[i+1,window,row[j?'current':'baseline'].n,row[j?'current':'baseline'].rejected].join(',')))].join('\n');
  await page.goto(home+'/integration/');await page.fill('#csv',csv);
  await page.selectOption('#cutoff','3');await page.click('#test');
  assert(await page.isDisabled('#fix'));assert(await page.isDisabled('#confirmPolicy'));await fits();
  await page.check('#acceptPolicy');await page.click('#confirmPolicy');
  assert.deepEqual(await download('#localCopy'),record.local);
  await page.fill('#csv','');assert.equal(await page.locator('#policyRecord').count(),0);
  console.log('PASS | same counts, single-target CSV | 3 pp conflict | identical rechecked local V2 | reset on edit');
  assert.deepEqual(errors,[]);
  assert(requests.every(url=>[home,publisher,'null'].includes(new URL(url).origin)));
}finally{await browser.close();}
