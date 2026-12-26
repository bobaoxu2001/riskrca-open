// Local UI regression test. RISK_CAPTURE optionally stores chart screenshots.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),fileURLToPath(new URL('../../frontend/',import.meta.url))]}));
const site=new URL(process.argv[2] || 'http://127.0.0.1:8349/');
const browser=await chromium.launch();
try{
  const problems=[];
  const page=await browser.newPage({reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>problems.push(e.message));
  await page.route('**/*',r=>{
    if(new URL(r.request().url()).origin===site.origin && r.request().method()==='GET')return r.continue();
    problems.push('Unexpected request');
    return r.abort();
  });
  // Allow for cold cross-region asset fetches. Keep the interaction deadline separate.
  const start=performance.now();
  await page.goto(site.href,{waitUntil:'networkidle',timeout:45000});
  console.log('Navigation to network idle (ms)',Math.round(performance.now()-start));
  const el=s=>page.locator(s);
  const text=s=>el(s).innerText();
  const tab=async id=>{await el('[data-view="'+id+'"]').click();};
  const pick=async id=>{await el('#choose').click();await el('[data-case="'+id+'"]').click();};
  async function sizes(view){
    for(const width of [1536,1024,861,768,510,390,360,320]){
      await page.setViewportSize({width,height:890});
      await page.evaluate(()=>document.fonts.ready);
      const out=await page.evaluate(()=>Array.from(document.querySelectorAll('.hero,#tabs,#plot,#legend,.scenario-stat,.scenario-values,.scenario-axis,.scenario-range'))
        .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.id||el.className));
      assert.deepEqual(out,[],view+' chart overflow at '+width+'px');
      if(process.env.RISK_CAPTURE&&[1536,390,320].includes(width))
        await el('.hero').screenshot({path:process.env.RISK_CAPTURE+'/'+view+'-'+width+'.png'});
    }
  }
  const observed=await text('#rates');
  await tab('whatif');
  assert.equal(await text('#whatif-rate'),'8%');
  assert.match(await text('#whatif-delta'),/8 pp below the observed 16%/);
  await sizes('mix');
  await el('#whatif-slider').fill('50');
  assert.equal(await text('#whatif-rate'),'12%');
  await el('#whatif-slider').press('End');
  assert.equal(await text('#whatif-rate'),'16%');
  await el('#whatif-slider').press('Home');
  assert.equal(await text('#whatif-rate'),'8%');
  assert.equal(await text('#rates'),observed);
  await tab('rates');
  assert.match(await text('#plot'),/25%.*24%/);
  await tab('mix');
  assert.match(await text('#plot'),/80%/);
  await pick('drift');await tab('whatif');
  assert.equal(await text('#whatif-rate'),'9%');
  await el('#whatif-slider').fill('50');
  assert.equal(await text('#whatif-rate'),'11%');
  await sizes('drift');
  await el('#whatif-slider').press('End');
  assert.equal(await text('#whatif-rate'),'13%');
  await pick('partial');
  assert.equal(await el('[data-view="rates"]').isVisible(),false);
  assert.match(await text('#legend'),/−2.10 to \+0.65 pp/);
  await sizes('bounds');
  await tab('whatif');
  assert.equal(await text('#whatif-delta'),'−2.10 pp');
  await el('#whatif-baseline').press('Home');
  await el('#whatif-current').press('End');
  assert.equal(await text('#whatif-delta'),'+0.65 pp');
  await sizes('unknown');
  assert.match(await text('#callout'),/blocked/);
  await pick('mix');
  assert.equal(await el('[data-view="rates"]').isVisible(),true);
  await page.setViewportSize({width:1300,height:890});
  await el('#custom').click();
  for(let i=0;i<6;i++)await el('#addrow').click();
  for(let i=2;i<8;i++){
    const fields=el('#rows .values').nth(i).locator('input');
    for(const [j,v] of [('LocalSegment'+i).padEnd(48,'x'),'300','21','420','19'].entries())
      await fields.nth(j).fill(v);
  }
  await el('#coverage').selectOption('complete');
  await el('#editForm .primary').click();
  await tab('whatif');
  assert.equal(await el('.scenario-values b').count(),8);
  await el('#whatif-slider').press('End');
  assert.match(await text('#whatif-delta'),/Matches/);
  await sizes('custom');
  assert.equal(await page.evaluate(()=>window.riskRCA.getState()),null);
  assert.deepEqual(problems,[]);
  console.log('PASS · Counterfactuals, selected-sample extremes, keyboard, eight custom groups, 320–1536px, no external requests.');
}finally{await browser.close();}
