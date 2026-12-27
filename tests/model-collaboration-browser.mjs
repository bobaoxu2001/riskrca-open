// No provider or credentials. Test the real SSE client against a local Playwright
// route that replays only model choices. Website tools execute in this new page.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),fileURLToPath(new URL('../../frontend/',import.meta.url))]}));
const base=new URL(process.argv.find(x=>x.startsWith('http'))||'http://127.0.0.1:8080/');
assert.equal(base.hostname,'127.0.0.1');
const data=JSON.parse(readFileSync(new URL('../data/model-collaboration.json',import.meta.url)));
const browser=await chromium.launch(process.argv.includes('--chrome')?{channel:'chrome'}:{});
try {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(6000);
  let pending=[],calls=0,delay=false;
  const failures=[];
  page.on('pageerror',e=>failures.push(e.message));
  await page.route('**/*',async route=>{
    const request=route.request();
    const url=new URL(request.url());
    if (url.origin!==base.origin) {
      failures.push('Unexpected outside request: '+url.origin);
      return route.abort();
    }
    if (url.pathname!=='/replay/chat/completions') return route.continue();
    calls++;
    if (delay) return; // No reply. The Stop button must abort this fetch.
    try {
      assert.ok(!request.headers()['authorization']);
      const {messages,tools=[]}=request.postDataJSON();
      assert.doesNotMatch(JSON.stringify(messages),/private prior/);
      const turn=pending.shift();
      assert.deepEqual(tools.map(t=>t.function.name),turn.available);
      const delta=turn.calls.length ? {tool_calls:turn.calls.map(c=>({
        index:0,id:'test-'+calls,type:'function',function:{name:c.name,arguments:JSON.stringify(c.arguments)},
      }))} : {content:'Untrusted <b>test</b>.'};
      const response={choices:[{delta,finish_reason:turn.calls.length?'tool_calls':'stop'}]};
      return route.fulfill({status:200,contentType:'text/event-stream',
        body:'data: '+JSON.stringify(response)+'\n\ndata: [DONE]\n\n'});
    } catch (error) {
      failures.push(error.message);
      return route.abort();
    }
  });
  await page.goto(base.href);
  const panel=page.locator('#modelReview');
  const progress=panel.locator('.model-progress');
  const submit=panel.locator('button[type=submit]');
  await panel.locator(':scope > summary').click();
  assert.equal(await panel.locator('option').count(),5);
  await submit.click();
  assert.match(await progress.innerText(),/No request sent/);
  assert.equal(calls,0);
  // Only a session-local, keyless test provider. No saved settings.
  const initial=await page.evaluate(()=>{
    const {engine}=window.__nsweb;
    engine.byokKey=true;
    engine.top.llm.publisherFunded=true;
    engine.top.llm.baseUrl=location.origin+'/replay';
    engine.history=[{role:'user',content:'private prior chat'}];
    return window.riskRCA.getState();
  });
  for (const t of data.trials) {
    const before=calls;
    pending=[...t.rounds];
    await panel.locator('select').selectOption(t.id);
    await panel.locator('input').fill(String(t.threshold));
    assert.equal(calls,before);
    assert.equal(await panel.locator('.model-preview p').textContent(),t.prompt);
    await submit.click();
    await page.waitForFunction(()=>!document.querySelector('#modelReview button[type=submit]').disabled);
    assert.deepEqual(failures,[]);
    assert.equal(pending.length,0);
    assert.equal(calls-before,t.rounds.length);
    assert.equal(await panel.locator('li').count(),t.receipts.length);
    assert.match(await panel.locator('.model-facts').innerText(),new RegExp(t.receipts.at(-1).verdict));
    if (t.id==='public') {
      assert.match(await panel.locator('.model-facts').innerText(),/below 3\.75 pp.*Brooklyn \+4\.34 pp/);
      const receipt=panel.locator('li details').last();
      await receipt.locator('summary').click();
      assert.match(JSON.parse(await receipt.locator('pre').innerText()).summary,/Brooklyn/);
    }
    assert.match(await panel.locator('.model-reply').innerText(),/unverified.*<b>test<\/b>/);
    assert.equal(await panel.locator('.model-reply b').count(),0);
    assert.deepEqual(await page.evaluate(()=>window.riskRCA.getState()),initial);
    assert.equal(await page.locator('#turnEvidence').isHidden(),true);
    assert.ok(await panel.evaluate(p=>p.scrollWidth<=p.clientWidth));
  }
  delay=true;
  const waiting=page.waitForRequest('**/replay/chat/completions');
  await submit.click();
  await waiting;
  await panel.getByRole('button',{name:'Stop',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#modelReview .model-progress').textContent.includes('Stopped.'));
  assert.ok(await panel.locator('.model-reply').isHidden());
  assert.deepEqual(failures,[]);
  console.log('Staged model panel passed. No key, local SSE replay, fresh reads, isolated history, mobile layout and stop.');
} finally {await browser.close();}
