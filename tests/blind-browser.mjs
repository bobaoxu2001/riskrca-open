import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {serveOffline,clientOrigin} from './exchange-offline.mjs';
import {reports,check,familyIds,size} from '../blind/challenge.mjs';
const folder=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),folder,join(folder,'../frontend/')]}));
const browser=await chromium.launch(process.argv.includes('--chrome')?{channel:'chrome'}:{});
try{
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1366,height:900}});
  await serveOffline(page);
  const external=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',req=>{
    if(req.method()!=='GET'||new URL(req.url()).origin!==clientOrigin)external.push(req.url());
  });
  const start=async suffix=>{
    await page.goto(clientOrigin+'/blind/'+suffix);
    await page.waitForSelector('#accept-A');
    return Number(new URL(page.url()).searchParams.get('round'));
  };
  const initial=await start('');
  assert.ok(initial>=1&&initial<=size);
  for(const id of familyIds(0)){
    assert.equal(await start('?round='+id),id);
    const batch=reports(id);
    for(const [i,item] of batch.entries())if(check(item).accepted)await page.click('#accept-'+'ABC'[i]);
    await page.click('#check');
    assert.match(await page.textContent('#score'),/3 of 3/);
    assert.equal(await page.locator('article.correct').count(),3);
    assert.equal(await page.locator('.explanation').count(),3);
    assert.equal(await page.isVisible('#trial'),false);
    await page.click('#next');
    assert.notEqual(Number(new URL(page.url()).searchParams.get('round')),id);
    assert.equal(await page.locator('button[aria-pressed=true]').count(),0);
    assert.equal(await page.isVisible('#trial'),false);
  }
  await start('?round=17');
  if(process.env.BLIND_CAPTURE)await page.screenshot({path:process.env.BLIND_CAPTURE});
  await page.focus('#accept-A');await page.keyboard.press('Space');
  assert.equal(await page.getAttribute('#accept-A','aria-pressed'),'true');
  await page.keyboard.press('Space');
  await page.locator('article summary').first().click();
  for(const width of [320,375,510,768,921,1024,1440]){
    await page.setViewportSize({width,height:790});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('article')).some(a=>a.scrollWidth>a.clientWidth+1)),false);
  }
  await page.click('#check');
  assert.match(await page.textContent('#score'),/1 of 3/);
  assert.equal(await page.locator('article.missed').count(),2);
  assert.match(await page.textContent('#cards'),/3.99 pp/);
  await page.setViewportSize({width:320,height:810});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  await page.reload();await page.waitForSelector('#accept-A');
  assert.equal(await page.locator('button[aria-pressed=true]').count(),0);
  assert.equal(await page.locator('.explanation').count(),0);
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  console.log('Practice challenge passed all eight outcomes, resets, shared IDs, keyboard, no storage, same-origin reads and 320–1440 px layouts.');
}finally{await browser.close();}
