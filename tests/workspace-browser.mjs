// A clean, uncredentialed project test. All non-site network calls fail it.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const {chromium} = require(require.resolve('playwright',{paths:[process.cwd(),fileURLToPath(new URL('../../frontend/',import.meta.url))]}));
const site = new URL(process.argv[2] || 'http://127.0.0.1:8080/');
const browser = await chromium.launch();
const problems=[];
try {
  const page=await browser.newPage({reducedMotion:'reduce',acceptDownloads:true});
  page.setDefaultTimeout(8000);
  page.on('pageerror',error=>problems.push(String(error)));
  page.on('response',response=>{if(response.status()>=400)problems.push(response.url());});
  await page.route('**/*',route=>{
    const request=route.request();
    if(new URL(request.url()).origin!==site.origin||request.method()!=='GET'){
      problems.push('Unexpected connection');
      return route.abort();
    }
    return route.continue();
  });
  // Allow for cold cross-region asset fetches. Keep the interaction deadline separate.
  const start=performance.now();
  await page.goto(site.href,{waitUntil:'networkidle',timeout:45000});
  console.log('Navigation to network idle (ms)',Math.round(performance.now()-start));
  const el=q=>page.locator(q);
  const text=q=>el(q).innerText();
  await el('.ns-chat').waitFor();
  for(const width of [1440,1024,768,390,360]){
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>document.fonts.ready);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    assert.ok(overflow<=1,'Unexpected page overflow at '+width+'px by '+overflow+'px');
    if(process.env.RISK_CAPTURE&&[1440,390].includes(width))await page.screenshot({path:process.env.RISK_CAPTURE+'/view-'+width+'.png',fullPage:true});
  }
  await page.setViewportSize({width:1366,height:900});
  await el('#run').click();
  await el('[data-trace="strategist"]').waitFor();
  await el('#runNote button').click();
  assert.match(await text('#body'),/website_attribute_change/i);
  await el('#close').click();
  await el('#decide').click();
  await el('#reason').fill('Test note <&> kept local.');
  await el('#reviewForm button').click();
  assert.match(await text('#action'),/Test note <&>/);
  const download=page.waitForEvent('download');
  await el('#export').click();
  const data=JSON.parse(await readFile(await (await download).path(),'utf8'));
  assert.equal(data.agent_run.steps.length,4);
  assert.equal(data.decision.production_action_authorized,false);
  await el('#threshold').press('End');
  assert.match(await text('#callout'),/Below the alert threshold/);
  assert.doesNotMatch(await text('#action'),/Test note/);
  assert.equal(await el('[data-trace]').count(),0);
  await el('#threshold').press('Home');
  await el('#custom').click();
  const field=el('[aria-label="Baseline rejected"]').first();
  await field.fill('9999');
  await el('#editForm .primary').click();
  assert.match(await text('#problem'),/baseline/);
  await field.fill('400');
  await el('[aria-label=Segment]').first().fill('In-house');
  await el('#editForm .primary').click();
  assert.match(await text('#breakdown'),/In-house/);
  assert.equal(await page.evaluate(()=>window.riskRCA.getState()),null);
  await el('#choose').click();
  await el('[data-case=drift]').click();
  await el('#run').click();
  await el('#choose').click();
  await el('[data-case=partial]').click();
  await el('#run').click();
  await el('[data-trace="strategist"]').waitFor();
  assert.equal(await el('[data-trace]').count(),3);
  assert.match(await text('#timeline'),/Skipped/);
  assert.doesNotMatch(await text('#timeline'),/In-house/);
  assert.deepEqual(problems,[]);
  console.log('PASS · 5 widths, chat mount, local decisions, JSON export, threshold reset, private inputs, case change mid-run and incomplete evidence.');
}finally{await browser.close();}

