// A private CSV import, an unsaved reviewer note, and a fresh print after a case switch.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),fileURLToPath(new URL('../../frontend/',import.meta.url))]}));
const browser=await chromium.launch();
const site=new URL(process.argv[2] || 'http://127.0.0.1:8349/');
try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  const failures=[];
  page.on('pageerror',err=>failures.push(err.message));
  await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin===site.origin&&r.request().method()==='GET'&&!u.search&&!u.href.includes('Private'))
      return r.continue();
    failures.push('Unexpected request');
    return r.abort();
  });
  // Allow for cold cross-region asset fetches. Keep the interaction deadline separate.
  const start=performance.now();
  await page.goto(site.href,{waitUntil:'networkidle',timeout:45000});
  console.log('Navigation to network idle (ms)',Math.round(performance.now()-start));
  const el=s=>page.locator(s);
  const print=async(name,required,excluded)=>{
    const artifact=await page.pdf({format:'Letter',printBackground:true,...(process.env.RISK_CAPTURE?{path:process.env.RISK_CAPTURE+'/'+name+'.pdf'}:{})});
    assert.ok(artifact.length>10000);
    assert.equal(await el('#memo').innerText(),'');
    await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
    const text=await el('#memo').textContent();
    assert.match(text,required);
    assert.doesNotMatch(text,excluded);
    assert.equal(await el('#memo img').count(),0);
    await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  };
  assert.equal(await el('#callout .peerLink').getAttribute('href'),'https://riskrca-review.vercel.app/#case=mix&threshold=2');
  await el('#run').click();
  await el('#runNote button').waitFor();
  await print('mix',/4 browser tool calls/,/API key|Private/);
  await el('#custom').click();
  const body=await (await page.request.get(new URL('inputs-example.csv',site).href)).text();
  const csv=async content=>el('#countsCSV').setInputFiles({name:'private.csv',mimeType:'text/csv',buffer:Buffer.from(content)});
  await csv(body.replace('Established','Private test'));
  await page.waitForFunction(()=>document.querySelector('#importStatus').textContent.includes('loaded'));
  await csv(body.replace('New,2000','New,1'));
  await page.waitForFunction(()=>document.querySelector('#problem').textContent.length>0);
  assert.equal(await el('[aria-label=Segment]').first().inputValue(),'Private test');
  await el('#editForm .primary').click();
  assert.equal(await el('.peerLink').count(),0);
  await el('#decide').click();
  await el('#reason').fill('Test <img src="bad"> & reviewer text.');
  await el('#reviewForm button').click();
  await print('custom',/Private test[\s\S]*Test <img/,/API key|browser tool calls/);
  assert.equal(await page.evaluate(()=>window.riskRCA.getState()),null);
  await el('#choose').click();
  await el('[data-case=partial]').click();
  await print('partial',/−2.10 and \+0.65 pp/,/Private test|reviewer text|API key/);
  assert.deepEqual(failures,[]);
  console.log('PASS · Local CSV, rejected replacement, private report, safely escaped note and clean print after case switch.');
} finally {await browser.close();}
