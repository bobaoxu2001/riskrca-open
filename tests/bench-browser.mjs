// A clean headless context. All assets are intercepted locally, no live endpoint.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const root=fileURLToPath(new URL('../',import.meta.url));
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),root,join(root,'../frontend/')]}));
const browser=await chromium.launch(process.argv.includes('--chrome')?{channel:'chrome'}:{});
try {
  const page=await browser.newPage({viewport:{width:1420,height:900},serviceWorkers:'block'});
  page.setDefaultTimeout(5000);
  const errors=[];
  let missing=false;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!=='https://bench.test'||req.method()!=='GET'||!/^\/[\w.\/-]+$/.test(url.pathname)||url.pathname.includes('..')){
      errors.push('Unexpected request '+url.origin);
      return route.abort();
    }
    if(missing&&url.pathname==='/data/bench-v5.json')return route.fulfill({status:503});
    const file=url.pathname==='/bench/'?'bench/index.html':url.pathname.slice(1);
    return route.fulfill({path:join(root,file),contentType:/\.m?js$/.test(file)?'text/javascript':undefined});
  });
  const go=id=>page.goto('https://bench.test/bench/?case='+id);
  const visible=s=>page.locator(s).isVisible();
  const text=s=>page.locator(s).innerText();
  const click=s=>page.locator(s).click();
  const capture=async name=>{
    if(process.env.BENCH_CAPTURE)await page.screenshot({path:join(process.env.BENCH_CAPTURE,name+'.png')});
  };
  const size=async width=>{
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'overflow at '+width);
  };
  await go('B01');
  await page.locator('#lab').waitFor();
  assert.deepEqual(await page.locator('#totals strong').allTextContents(),['8 / 30','30 / 30','11 / 30']);
  assert.equal(await visible('#answer'),false);
  assert.equal(await page.locator('#case option').count(),30);
  await click('#groups');
  assert.match(await text('#finding'),/\+9 pp[\s\S]*-9 pp/);
  await click('#reveal');
  assert.match(await text('#comparison'),/GROUPS[\s\S]*BOTH[\s\S]*Miss/);
  assert.match(await text('#route'),/Groups → Contributions → BOTH/);
  assert.match(await text('#guard'),/Rejected · BOTH → GROUPS[\s\S]*Review the flagged groups/);
  await click('#repeat');
  assert.match(await text('#verified'),/2 fresh results match/);
  await size(1420);
  await capture('bench-desktop');
  await page.selectOption('#choice','HOLD');
  assert.match(await text('#comparison'),/Your call[\s\S]*HOLD[\s\S]*Miss/);
  for(const w of [360,320,390,768,958,1260,1440])await size(w);
  await click('#next');
  assert.ok(!await visible('#answer'));
  await page.selectOption('#case','B03');
  await click('#contributions');
  assert.match(await text('#finding'),/Withheld/);
  await click('#reveal');
  assert.match(await text('#correct'),/HOLD/);
  await click('#miss');
  assert.equal(await page.inputValue('#case'),'B04');
  assert.match(await text('#route'),/Groups \+ Overall \+ Contributions/);
  await size(390);
  await page.evaluate(()=>window.scrollTo(0,0));
  await capture('bench-mobile');
  await click('#all summary');
  assert.equal(await page.locator('#all tbody tr').count(),30);
  await click('#all tbody tr:last-child button');
  assert.equal(await page.inputValue('#case'),'B30');
  await size(320);
  await click('#next');
  assert.equal(await page.inputValue('#case'),'B01');
  await go('unknown');
  await page.locator('#lab').waitFor();
  assert.equal(await page.inputValue('#case'),'B01');
  const log=JSON.parse(readFileSync(join(root,'data/bench-v5.json')));
  await size(1440);
  for(const t of log.trials) {
    await page.selectOption('#case',t.id);
    await click('#reveal');
    await click('#repeat');
    await page.locator('#verified').filter({hasText:'fresh results match'}).waitFor();
    assert.match(await text('#correct'),new RegExp('^'+t.rules.answer));
    assert.equal(await page.locator('#comparison div').count(),3);
    assert.match(await text('#guard'),t.checks.answer===t.rules.answer?/Matches current rules/:/Rejected/);
  }
  missing=true;
  await go('B03');
  await page.locator('#loading').filter({hasText:'unavailable'}).waitFor();
  assert.ok(!await visible('#lab'));
  assert.deepEqual(errors,[]);
  console.log('Decision lab · all 30 cases replayed · no external traffic · 320–1440 px · missing log fails closed');
} finally {await browser.close();}
