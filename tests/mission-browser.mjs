import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {serveOffline,clientOrigin,publisherOrigin} from './exchange-offline.mjs';

const folder=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),folder,join(folder,'../frontend/')]}));
const browser=await chromium.launch(process.argv.includes('--chrome')?{channel:'chrome'}:{});
const {trials}=JSON.parse(readFileSync(join(folder,'data/mission-browser.json')));
try {
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1366,height:900}});
  await serveOffline(page);
  const remote=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{
    const u=new URL(r.url());
    if(u.origin!==clientOrigin)remote.push({origin:u.origin,method:r.method(),path:u.pathname});
  });
  const wait=async mode=>{
    await page.waitForFunction(m=>[m,'error'].includes(document.getElementById('state').dataset.state),mode,{timeout:6000});
    assert.equal(await page.getAttribute('#state','data-state'),mode,await page.textContent('#state')+' '+errors);
  };
  await page.goto(clientOrigin+'/mission/');
  await wait('recorded');
  assert.equal(await page.locator('#cards tr').count(),39);
  assert.equal(await page.locator('#history tr').count(),6);
  assert.deepEqual(await page.locator('#metrics td:first-of-type').allTextContents(),['27/39','14/39','11/39','39/39']);
  if(process.env.MISSION_CAPTURE)await page.screenshot({path:process.env.MISSION_CAPTURE});
  await page.click('#decline');
  await wait('declined');
  assert.equal(await page.isVisible('#result'),false);
  for(const trial of trials){
    await page.selectOption('#case',String(trial.sample));
    await page.click('#replay');
    await wait('replay');
    assert.match(await page.textContent('#path'),new RegExp(trial.guard.outcome));
    assert.equal(JSON.parse(await page.textContent('#receipt')).receipt.requestId,trial.run.report.requestId);
    assert.equal((await page.textContent('#model')).includes('Model agreed'),trial.guard.accepted);
    if(trial.sample===529)assert.doesNotMatch(await page.textContent('#path'),/Queues/);
  }
  assert.deepEqual(remote,[]);
  for(const trial of trials){
    await page.selectOption('#case',String(trial.sample));
    await page.click('#connect');
    await wait('live');
    const receipt=JSON.parse(await page.textContent('#receipt')).receipt;
    assert.notEqual(receipt.requestId,trial.run.report.requestId);
    assert.deepEqual(receipt.packet,trial.run.report.packet);
    assert.equal(receipt.sample,trial.sample);
    if(trial.sample===17)assert.match(await page.textContent('#verdict'),/Review Queue 2/);
  }
  assert.ok(remote.every(r=>r.method==='GET'&&r.origin===publisherOrigin));
  assert.equal(remote.filter(r=>r.path==='/agent-manifest.json').length,6);
  await page.locator('details summary').first().click();
  for(const width of [320,375,720,1024,1440]){
    await page.setViewportSize({width,height:790});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  }
  const url=publisherOrigin+'/agent-manifest.json';
  await page.route(url,r=>r.abort());
  await page.click('#connect');
  await wait('error');
  assert.equal(await page.isVisible('#result'),false);
  assert.equal(await page.textContent('#receipt'),'');
  await page.unroute(url);
  await page.route(url,async r=>{await new Promise(resolve=>setTimeout(resolve,400));await r.fallback();});
  await page.click('#connect');
  await page.click('#stop');
  await wait('cancelled');
  await page.waitForTimeout(500);
  await wait('cancelled');
  assert.equal(await page.isVisible('#result'),false);
  assert.deepEqual(errors,[]);
  console.log('Mission: six replays, six isolated cross-origin checks, decline, disconnect, cancellation and layout passed.');
}finally{await browser.close();}
