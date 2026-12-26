// Start a static server in agentic, then node tests/review-browser.mjs http://127.0.0.1:8863/
// All input files are fixtures. Inspect external links locally and never follow them.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {parseClaim,verifyClaim} from '../reviewer/claim.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),fileURLToPath(new URL('../../frontend/',import.meta.url))]}));
const site=new URL(process.argv[2] || 'http://127.0.0.1:8863/');
const fixture=name=>readFile(new URL('../'+name,import.meta.url),'utf8');
const source=JSON.parse(await fixture('sources/nyc-311.json'));
const desktop={width:1366,height:900};
const browser=await chromium.launch();
try {
  const faults=[];
  const context=await browser.newContext({viewport:desktop,reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true});
  const page=await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror',error=>faults.push(error.message));
  await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    if(req.method()==='GET' && url.origin===site.origin && !url.search && !/Private|\/study\//i.test(url.pathname))
      return route.continue();
    faults.push('Unexpected request '+req.method()+' '+url.origin);
    return route.abort();
  });
  await page.goto(site.href,{waitUntil:'networkidle',timeout:45000});
  const el=selector=>page.locator(selector);
  const text=selector=>el(selector).innerText();
  const click=selector=>el(selector).click();
  const pick=async id=>{
    await click('#choose');
    await click('[data-case="'+id+'"]');
    assert.deepEqual(await page.evaluate(()=>window.riskRCA.getState()),{id,threshold:2});
    assert.equal(await el('#callout .peerLink').getAttribute('href'),'https://riskrca-review.vercel.app/#case='+id+'&threshold=2');
  };
  const run=async()=>{
    await click('#run');
    await el('#runNote button').waitFor();
    assert.equal(await el('#timeline [data-trace]').count(),4);
    assert.equal(await text('#mode'),'Completed');
  };
  async function portrait(state) {
    for(const width of [320,360,390]){
      await page.setViewportSize({width,height:800});
      const issues=await page.evaluate(async()=>{
        await document.fonts.ready;
        // The counts table and the row editor have their own scrolling containers.
        const selectors='html,main,.frame,.intro,#context,.hero,#tabs,#plot,#legend,.investigation,#timeline,#callout,#evidence,.groupPanel,.groupItem,.reviewBox,.handoffLinks,.reviewActions,#modal,#body,.sourceTable,#editForm,.coverageLine';
        return Array.from(document.querySelectorAll(selectors))
          .filter(e=>e.clientWidth>0&&e.scrollWidth>e.clientWidth+1)
          .map(e=>(e.id||e.className||e.tagName)+' '+e.scrollWidth+' > '+e.clientWidth);
      });
      if(issues.length)faults.push(state+' '+width+'px overflow: '+issues.join(', '));
    }
    await page.setViewportSize(desktop);
  }
  async function printBrief(){
    // Inspect the same memo Chromium actually printed, before afterprint clears it.
    await page.evaluate(()=>window.addEventListener('beforeprint',()=>{
      window.printedText=document.querySelector('#memo').textContent;
    },{once:true}));
    const pdf=await page.pdf({format:'Letter',printBackground:true});
    assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
    assert.ok(pdf.length>10000);
    const memo=await page.evaluate(()=>{const t=window.printedText;delete window.printedText;return t;});
    assert.match(memo,/No enforcement authorized/);
    assert.equal(await el('#memo').textContent(),'');
    return memo;
  }
  async function claim(id,verdict){
    const waiting=page.waitForEvent('download');
    await click('#claimDownload');
    const file=await waiting;
    let packet;
    try{
      assert.equal(file.suggestedFilename(),'RiskRCA-'+id+'.claim.json');
      packet=parseClaim(await readFile(await file.path(),'utf8'));
    }finally{await file.delete();}
    const result=verifyClaim(packet);
    assert.equal(result.ok,true,result.error);
    assert.equal(result.source,'unverified');
    assert.equal(result.production_action_authorized,false);
    assert.equal(result.computed.verdict,verdict);
    return {packet,computed:result.computed};
  }
  async function importFile(name){
    await click('#custom');
    const csv=(await fixture('inputs-'+name+'.csv')).replace('Established','Private account');
    await el('#countsCSV').setInputFiles({name:'private.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
    await page.waitForFunction(()=>document.querySelector('#importStatus').textContent.includes('loaded'));
    assert.equal(await el('#rows .values').count(),2);
  }
  async function held(){
    assert.equal(await page.evaluate(()=>window.riskRCA.getState()),null);
    assert.equal(await el('.peerLink,#claimDownload,#timeline [data-trace],#groupCheck em.flag').count(),0);
    assert.equal(await text('#groupCheck .tag'),'On hold');
    assert.equal(await el('[data-view=rates]').isVisible(),false);
    assert.match(await text('#sensitivity'),/cannot unlock/);
  }

  await pick('public');
  assert.equal(await text('#domain'),'NYC 311');
  assert.match(await text('#metric'),/no same-day closure recorded/i);
  assert.match(await text('#context'),/20,839.*Bronx.*Brooklyn.*Jan 13–19.*Jan 20–26/);
  assert.match(await text('#rates'),/86\.11%[\s\S]*6,548 \/ 7,604[\s\S]*89\.63%[\s\S]*11,862 \/ 13,235[\s\S]*\+3\.51 pp/);
  assert.match(await text('#callout'),/\+0\.14 pp.*\+3\.38 pp/);
  const adTerms=/\b(ads?|advertisers?|reject(?:ion|ions|ed))\b/i;
  for(const section of ['.intro','#context','.hero','#timeline','#callout','#evidence'])
    assert.doesNotMatch(await text(section),adTerms);
  await portrait('city');
  await click('#sources');
  await el('#sourceLinks a').nth(1).waitFor();
  assert.match(await text('#dialogTitle'),/20,839/);
  assert.match(await text('#body'),/\+3\.513 to \+3\.506/);
  assert.deepEqual(await el('#body tbody td').allTextContents(),
    ['Jan 13','7,604','1,056','6,548','0','Jan 20','13,235','1,373','11,861','1']);
  assert.equal(await el('#body a').first().getAttribute('href'),source.dataset);
  assert.equal(await el('#body a').nth(1).getAttribute('href'),'./sources/nyc-311.json');
  for(const [i,week] of source.weeks.entries()){
    const query=new URL(await el('#sourceLinks a').nth(i).getAttribute('href'));
    assert.equal(query.origin+query.pathname,source.endpoint);
    assert.deepEqual(Object.fromEntries(query.searchParams),week.checkQuery);
  }
  await portrait('source dialog');
  await click('#close');
  await click('[data-view=mix]');
  assert.equal(await text('#chartTitle'),'Request share');
  assert.match(await el('#plot [role=img]').getAttribute('aria-label'),/^Group shares/);
  assert.doesNotMatch(await text('.hero'),adTerms);
  await click('[data-view=whatif]');
  assert.doesNotMatch(await text('.hero'),adTerms);
  await el('#whatif-slider').press('End');
  assert.equal(await text('#whatif-rate'),'89.63%');
  await run();
  assert.doesNotMatch(await text('#timeline'),adTerms);
  const cityMemo=await printBrief();
  assert.doesNotMatch(cityMemo,adTerms);
  assert.match(cityMemo,/erm2-nwe9[\s\S]*one missing stamp[\s\S]*4 browser tool calls/);
  const city=await claim('public','RATE_SHIFT');
  assert.deepEqual(city.packet.rows.map(r=>[r.name,r.baseline.n,r.baseline.rejected,r.current.n,r.current.rejected]),
    [['Bronx',4734,4004,7865,6869],['Brooklyn',2870,2544,5370,4993]]);
  assert.equal(city.computed.delta.toFixed(6),'3.513419');
  assert.equal(city.computed.masked,false);
  // A new threshold should clear the old trace and leave just Brooklyn on review.
  await el('#threshold').fill('4');
  assert.equal(await el('#timeline [data-trace]').count(),0);
  assert.deepEqual(await el('#groupCheck .groupItem:has(em.flag) b').allTextContents(),['Brooklyn']);
  const raised=await claim('public','MONITOR');
  assert.equal(raised.packet.threshold,4);
  assert.equal(raised.computed.masked,true);
  assert.deepEqual(raised.computed.screen.map(g=>g.flagged),[false,true]);

  await pick('offset');
  assert.equal(await el('#context').isVisible(),false);
  assert.match(await text('#rates'),/15%[\s\S]*15%[\s\S]*\b0 pp/);
  assert.match(await text('#groupCheck h3'),/What the total missed/);
  assert.deepEqual(await el('#groupCheck .groupItem strong').allTextContents(),['+20 pp','−20 pp']);
  assert.deepEqual(await el('#groupCheck .groupItem span').allTextContents(),['+16.56 to +23.44','−23.44 to −16.56']);
  assert.equal(await el('#groupCheck em.flag').count(),2);
  await click('#groupCheck summary');
  assert.match(await text('#groupCheck details'),/Bonferroni.*2 groups/);
  await run();
  await portrait('offset');
  const offset=await claim('offset','MONITOR');
  assert.equal(offset.computed.masked,true);
  assert.equal(offset.computed.action,'REVIEW_SEGMENTS');
  const altered=structuredClone(offset.packet);
  Object.assign(altered.claim,{mix:1,within:-1});
  const challenge=verifyClaim(altered);
  assert.equal(challenge.balanced,true);
  assert.equal(challenge.ok,false);
  const memo=await printBrief();
  assert.match(memo,/Review separately.*A \+20 pp.*B −20 pp/);
  assert.doesNotMatch(memo,/Bronx|Brooklyn|erm2-nwe9/);

  await importFile('legacy');
  assert.equal(await el('#coverage').inputValue(),'unverified');
  await portrait('legacy editor');
  await click('#editForm .primary');
  await held();
  assert.match(await text('#callout'),/Coverage is unverified/);
  assert.match(await text('#rates'),/\+7 pp/);
  assert.equal(await el('[data-view=whatif]').isVisible(),false);
  await portrait('legacy hold');
  await click('#run');
  assert.equal(await el('#coverage').inputValue(),'unverified');
  assert.equal(await el('[aria-label=Segment]').first().inputValue(),'Private account');
  await el('#coverage').selectOption('complete');
  await click('#editForm .primary');
  const confirmed=await claim('custom','MIX_SHIFT');
  assert.deepEqual(confirmed.packet.rows.map(r=>r.name),['Group 1','Group 2']);
  assert.doesNotMatch(JSON.stringify(confirmed.packet),/Private account|private\.csv/);
  assert.equal(confirmed.computed.mix,8);
  assert.equal(confirmed.computed.within,-1);

  await importFile('incomplete');
  assert.equal(await el('#coverage').inputValue(),'incomplete');
  assert.deepEqual(await el('[aria-label="Baseline unknown"]').evaluateAll(list=>list.map(i=>i.value)),['100','100']);
  await el('#coverage').selectOption('complete');
  await click('#editForm .primary');
  assert.match(await text('#problem'),/complete coverage conflicts with unknown outcomes/i);
  await el('#coverage').selectOption('incomplete');
  await click('#editForm .primary');
  await held();
  assert.match(await text('#legend'),/200 unknown outcomes[\s\S]*−3\.64 to \+5\.45 pp/);
  await click('[data-view=whatif]');
  assert.equal(await text('#whatif-delta'),'−3.64 pp');
  await el('#whatif-baseline').press('Home');
  assert.equal(await text('#whatif-delta'),'+5.45 pp');
  await portrait('unknown outcomes');
  await el('#threshold').press('Home');
  assert.equal(await el('#threshold').inputValue(),'0');
  await held();
  const partial=await printBrief();
  assert.match(partial,/−3\.64 and \+5\.45 pp/);
  assert.doesNotMatch(partial,/Private account|browser tool calls/);
  // Add unknowns in the other window too. The original 200 must survive editing.
  await click('#run');
  assert.equal(await el('#coverage').inputValue(),'incomplete');
  await el('[aria-label="Current unknown"]').first().fill('100');
  await click('#editForm .primary');
  await click('[data-view=whatif]');
  assert.equal(await el('#whatif-baseline').getAttribute('max'),'200');
  assert.equal(await el('#whatif-current').getAttribute('max'),'100');
  assert.equal(await text('#whatif-delta'),'−4.11 pp');
  await el('#whatif-current').press('End');
  await el('#whatif-baseline').press('Home');
  assert.equal(await text('#whatif-delta'),'+9.74 pp');
  await held();
  assert.deepEqual(faults,[]);
  console.log('PASS · NYC 311 source, real print, independent claims, offset warnings, CSV holds and recovery, 320–390px, no external requests.');
}finally{await browser.close();}
