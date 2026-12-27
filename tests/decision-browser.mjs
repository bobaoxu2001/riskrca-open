// No external requests or provider calls. Run against a loopback static server.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {mkdir} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),fileURLToPath(new URL('../../frontend/',import.meta.url))]}));
const url=new URL(process.argv[2]||'http://127.0.0.1:8864/');
assert.equal(url.hostname,'127.0.0.1');
const images=process.env.RISK_CAPTURE;
const browser=await chromium.launch(process.argv.includes('--chrome')?{channel:'chrome'}:{});
try{
  const page=await browser.newPage({viewport:{width:1280,height:1024},reducedMotion:'reduce',serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',route=>{
    const req=route.request();
    if(new URL(req.url()).origin===url.origin&&req.method()==='GET')return route.continue();
    errors.push('Unexpected external request');return route.abort();
  });
  page.setDefaultTimeout(10000);
  const loc=s=>page.locator(s);
  const text=s=>loc(s).innerText();
  async function capture(label,s){
    if(!images)return;
    await mkdir(images,{recursive:true});
    await page.evaluate(()=>document.fonts.ready);
    await loc(s).screenshot({path:join(images,label+'.png'),animations:'disabled'});
  }
  await page.goto(new URL('?case=drift',url).href);
  await loc('#timeline .step').first().waitFor();
  await capture('01-start','#rates');
  const slider=page.getByRole('slider',{name:'Alert threshold'});
  for(let n=0;n<4;n++)await slider.press('ArrowRight');
  assert.equal(await slider.inputValue(),'4');
  await capture('02-review','#evidence');
  assert.match(await text('#action'),/from New first/);
  assert.match(await text('#contributionNote'),/New.*\+8 pp.*20%.*\+1.60 pp/);
  assert.match(await text('#groupCheck'),/Established[\s\S]+Monitor[\s\S]+New[\s\S]+Review/);
  await loc('#run').click();
  await loc('#runNote button').waitFor();
  assert.match(await text('#timeline'),/from New first/);
  assert.match(await loc('.peerLink').getAttribute('href'),/case=drift&threshold=4$/);
  await capture('03-tools','.investigation');
  await page.setViewportSize({width:375,height:812});
  await capture('04-mobile','#groupCheck');
  for(const w of [320,360,375,390,768,900,1100,1366]){
    await page.setViewportSize({width:w,height:900});
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    assert.ok(overflow<=1,'Page overflow at '+w);
  }
  const csv=async(rows)=>{
    await loc('#custom').click();
    const header='segment,baseline_ads,baseline_rejected,current_ads,current_rejected,baseline_unknown,current_unknown,coverage';
    await loc('#countsCSV').setInputFiles({name:'fixture.csv',mimeType:'text/csv',buffer:Buffer.from([header,...rows].join('\n'))});
    await page.locator('#importStatus').filter({hasText:'loaded'}).waitFor();
    await loc('#editForm .primary').click();
    await loc('#modal').waitFor({state:'hidden'});
  };
  await page.goto(url.href);
  await csv(['A,99,10,99,90,0,0,complete','B,500,100,500,150,0,0,complete']);
  assert.match(await text('#action'),/from B first/);
  assert.match(await text('#groupCheck'),/A[\s\S]+Hold[\s\S]+B[\s\S]+Review/);
  assert.match(await text('#contributionNote'),/^B · /);
  await capture('05-hold','#evidence');
  await csv(['A','B'].map(n=>n+',100000,25000,100000,26999,0,0,complete'));
  assert.match(await text('#rates'),/1\.999/);
  await loc('#checks details').filter({hasText:'Threshold'}).locator('summary').click();
  assert.match(await text('#checks'),/1\.999 pp falls below/);
  await capture('06-threshold','#checks');
  await csv(['A','B'].map(n=>n+',105,17,105,25,0,0,complete'));
  await loc('#checks details').filter({hasText:'95% interval'}).locator('summary').click();
  assert.match(await text('#checks'),/0\.003.*excludes zero/);
  assert.doesNotMatch(await text('#action'),/from [AB] first/);
  await capture('07-interval','#checks');
  await page.goto(new URL('?case=public#nyc-replay',url).href);
  await loc('#modal[open] .quotes').waitFor();
  assert.match(await text('.recount'),/3\.51[\s\S]+3\.75[\s\S]+4\.34/);
  assert.match(await loc('#modal .peerLink').getAttribute('href'),/case=public&threshold=3.75$/);
  await capture('08-city','#modal');
  for(const w of [320,375,768]){
    await page.setViewportSize({width:w,height:812});
    assert.ok(await loc('#modal').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    if(w===375)await capture('09-city-mobile','#modal');
  }
  await loc('[data-replay=mix]').click();
  assert.match(await text('#dialogTitle'),/Four successful reads/);
  await loc('[data-replay=city]').press('Enter');
  assert.equal(await loc('[data-replay=city]').getAttribute('aria-pressed'),'true');
  await loc('#modal summary').click();
  const downloaded=page.waitForEvent('download');
  await loc('#modal [download]').click();
  const file=await (await downloaded).path();
  const {readFile}=await import('node:fs/promises');
  const log=JSON.parse(await readFile(file,'utf8'));
  assert.equal(log.trials.length,5);
  const source=log.trials.find(t=>t.test==='sequencePublic');
  for(const line of await loc('.quotes span').allTextContents())assert.ok(source.answer.includes(line.slice(1,-1)));
  await page.keyboard.press('Escape');
  assert.equal(await loc('#threshold').inputValue(),'2');
  await page.setViewportSize({width:1440,height:1000});
  await page.reload();
  await loc('#modal[open]').waitFor();
  await loc('[data-replay=traces]').click();
  await loc('.trace-total').waitFor();
  assert.equal(await loc('.trace-list details').count(),5);
  assert.match(await text('.trace-total'),/0 \/ 5/);
  assert.equal(await loc('#trace-panel [download]').count(),2);
  await capture('11-traces','#modal');
  await loc('.trace-list summary').first().press('Enter');
  assert.match(await text('.trace-text >> nth=0'),/website_inspect_case/);
  await loc('.trace-list summary').first().press('Enter');
  for(const w of [320,375,768]){
    await page.setViewportSize({width:w,height:812});
    assert.ok(await loc('#modal').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    if(w===375)await capture('12-traces-mobile','#modal');
  }
  await page.goto(new URL('?case=mix#model-traces',url).href);
  await loc('.trace-total').waitFor();
  await loc('[data-replay=city]').click();
  await loc('#modal .quotes').waitFor();
  await page.keyboard.press('Escape');
  assert.deepEqual(errors,[]);
  console.log('PASS · keyboard threshold, strategy target, weighted deltas, held group, precision and eight viewport widths');
}finally{await browser.close()}
