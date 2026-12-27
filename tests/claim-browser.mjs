// Offline integration test. Stage the real reviewer, fulfill both origins from
// their local files, and block every other request. No deployed site is used.
// Run with Node 22+, Playwright and Chromium: node tests/claim-browser.mjs
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {makeReport} from '../publisher/site-actions.js';
import {parseClaim,verifyClaim} from '../reviewer/claim.mjs';
const require=createRequire(import.meta.url);
const root=fileURLToPath(new URL('../',import.meta.url));
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),root,join(root,'../frontend/')]}));
const caller='https://second-look.test', publisher='https://riskrca-open.vercel.app';
const stage=await mkdtemp(join(tmpdir(),'second-look-test-'));
const requests=[],errors=[];
let browser;
try{
  execFileSync(process.execPath,[join(root,'scripts/build-reviewer.mjs'),stage]);
  const data=async file=>readFile(join(stage,file),'utf8');
  const csp=Object.fromEntries(JSON.parse(await data('vercel.json')).headers[0].headers.map(h=>[h.key,h.value]));
  browser=await chromium.launch(process.argv.includes('--chrome')?{channel:'chrome'}:{});
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1400,height:960}});
  const page=await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror',error=>errors.push(error.message));
  let approve=false, holdManifest;
  await context.route('**/*',async route=>{
    const req=route.request(), url=new URL(req.url()), peer=url.origin===publisher;
    const file=url.pathname.slice(1)||'index.html';
    requests.push(url.origin+url.pathname);
    if(req.method()!=='GET' || !(peer?approve:url.origin===caller) ||
        !/^[a-zA-Z0-9._/-]+$/.test(file) || file.includes('..') || url.search){
      errors.push('Unexpected request '+url.origin);
      return route.abort();
    }
    const contentType=/\.m?js$/.test(file)?'text/javascript':undefined;
    const headers=peer?{'Access-Control-Allow-Origin':'*'}:csp;
    if(file==='favicon.ico') return route.fulfill({status:204});
    if(peer && file==='agent-manifest.json' && holdManifest) await holdManifest;
    await route.fulfill({path:join(peer?root:stage,file),contentType,headers});
  });
  const loc=s=>page.locator(s);
  const click=s=>loc(s).click();
  const content=s=>loc(s).textContent();
  const capture=async name=>{
    if(process.env.REVIEW_CAPTURE) await page.screenshot({path:join(process.env.REVIEW_CAPTURE,name+'.png'),fullPage:true});
  };
  const dimensions=async (width,mode)=>{
    await page.setViewportSize({width,height:960});
    const overflow=await page.evaluate(()=>{
      const elements=[...document.querySelectorAll('.math,.paper,table,.trip,.local-input,.assignment-row,body')];
      return elements.filter(el=>el.clientWidth>0 && el.scrollWidth>el.clientWidth+2)
        .map(el=>[el.id||el.className||el.tagName,el.clientWidth,el.scrollWidth]);
    });
    assert.deepEqual(overflow,[],mode+' width '+width+' '+JSON.stringify(overflow));
  };
  // Wait until the page has handled same-document navigation, including
  // cleanup. A hash change alone must not make a public request.
  const navigate=hash=>page.evaluate(hash=>new Promise(resolve=>{
    if(location.hash===hash)return resolve();
    addEventListener('hashchange',()=>resolve(),{once:true});
    location.hash=hash;
  }),hash);
  const selection=async(id,value)=>{
    assert.equal(await loc('#case').inputValue(),id);
    assert.equal(await loc('#threshold').inputValue(),value);
    assert.equal(await loc('#connect').isDisabled(),!id||!value);
  };
  await page.goto(caller+'/#case=public&threshold=3.75',{waitUntil:'networkidle'});
  await selection('public','3.75');
  assert.match(await content('#case-description'),/NYC/);
  assert.doesNotMatch(await content('#intro'),/ad rejection/i);
  await navigate('#case=offset&threshold=0');
  await selection('offset','0');
  assert.match(await content('#case-description'),/opposite/);
  assert.equal(await loc('#threshold option[data-exact]').count(),0);
  await navigate('#case=drift&threshold=4.50');
  await selection('drift','4.5');
  for(const raw of ['', '%20', '0x2', '-1', '10.01', 'NaN', 'Infinity', '1e-9999', '2&threshold=3']){
    await navigate('#case=public&threshold='+raw);
    await selection('public','');
    assert.match(await content('#status'),/valid threshold/);
    await loc('#consent').evaluate(form=>form.requestSubmit());
    assert.equal(await loc('#outcome').isVisible(),false);
  }
  await navigate('#case=unknown&threshold=3.75');
  await selection('','3.75');
  await loc('#case').selectOption('public');
  await selection('public','3.75');
  assert.equal(await loc('#status').isVisible(),false);
  await click('#local-link');
  await loc('#local').waitFor();
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await loc('#local').isVisible(),true);
  assert.equal(await loc('#connect').isVisible(),false);
  assert.equal(requests.filter(x=>x.startsWith(publisher)).length,0);
  await capture('file-start');
  const beforeNavigation=requests.length;
  await context.setOffline(true);
  assert.equal(await loc('#intro a[href*="exchange"]').getAttribute('href'),'https://riskrca-open.vercel.app/exchange/');
  await navigate('#assignment');
  assert.equal(await content('#local-title'),'Right numbers. Wrong group.');
  assert.match(await content('#local-signal'),/7\/8 checks passed/);
  assert.equal(await loc('#local-table .mismatch').count(),1);
  assert.match(await content('#local-table .mismatch'),/Group 1/);
  assert.equal(await content('.assignment-row [data-status="REVIEW"]'),'Review');
  await capture('wrong-target');
  for(const width of [320,375,412,700,780,781,960,1024,1400])await dimensions(width,'wrong target');
  // Chrome can recheck the icon on a fragment change. No such navigation
  // occurs during file processing, where we require zero requests of any kind.
  assert.deepEqual(requests.slice(beforeNavigation).filter(url=>url!==caller+'/lens.svg'),[]);
  const before=requests.length;
  await click('#apply-fix');
  assert.match(await content('#local-signal'),/8\/8 checks passed/);
  assert.equal(await loc('#local-table .mismatch').count(),0);
  await capture('fixed-target');
  await click('#clear-local');
  assert.equal(await loc('#local-result').isVisible(),false);
  await click('#try-target');
  assert.equal(await content('#local-title'),'Right numbers. Wrong group.');
  const chooseTarget=page.waitForEvent('download');
  await click('#download-claim');
  const demo=await chooseTarget;
  assert.deepEqual(parseClaim(await readFile(await demo.path(),'utf8')),parseClaim(await data('wrong-target.json')));
  await demo.delete();
  await click('#try-wrong');
  assert.equal(await content('#local-title'),'Right total. Wrong explanation.');
  assert.equal(await loc('#local-table .mismatch').count(),4);
  assert.match(await content('#local-source'),/unverified/);
  assert.match(await content('#download-claim'),/original/i);
  await capture('file-wrong');
  await click('#apply-fix');
  assert.equal(await loc('#local-result').getAttribute('data-state'),'matched');
  assert.equal(await loc('#local-table .mismatch').count(),0);
  await capture('file-corrected');
  const event=page.waitForEvent('download');
  await click('#download-claim');
  const download=await event;
  const corrected=parseClaim(await readFile(await download.path(),'utf8'));
  assert.deepEqual(corrected,parseClaim(await data('example.json')));
  assert.ok(verifyClaim(corrected).ok);
  const upload=async bytes=>loc('#claim-file').setInputFiles({
    name:'claim.json',mimeType:'application/json',buffer:Buffer.from(bytes),
  });
  await upload(await data('legacy-example.json'));
  await loc('#local-result[data-version="1"]').waitFor();
  assert.match(await content('#local-signal'),/Legacy V1.*No group assignment check/);
  assert.match(await content('#local-summary'),/cannot verify who was assigned/);
  assert.doesNotMatch(await content('#local-table'),/Review order|Row status/);
  await upload(await data('wrong-target.json'));
  await loc('#local-result[data-version="2"][data-state=rejected]').waitFor();
  assert.equal(await content('#local-title'),'Right numbers. Wrong group.');
  await click('#apply-fix');
  assert.match(await content('#local-signal'),/8\/8 checks passed/);
  const original=await data('wrong-example.json');
  await upload(original);
  await loc('#local-result[data-state=rejected]').waitFor();
  const valid=await data('example.json');
  const schema=JSON.parse(await data('claim.schema.json'));
  const control=new RegExp(schema.$defs.row.properties.name.not.pattern);
  assert.ok(control.test('A\nB')&&!control.test('纽约'));
  const unicode=valid.replace('Established','纽约');
  await upload(unicode);
  await loc('#local-result[data-state=matched]').waitFor();
  assert.match(await content('#local-rows'),/纽约/);
  for (const bytes of ['{"secret":"hidden"}', Buffer.of(0xff), ' '.repeat(32769),
    valid.replace('Established','ＮＥＷ'),valid.replace('Established','<invalid>')]){
    await upload(bytes);
    await loc('#local-status.error').waitFor();
    assert.equal(await loc('#local-result').isVisible(),false);
    assert.equal(await loc('#local-rows tr').count(),0);
    assert.equal((await content('body')).includes('hidden'),false);
    await upload(valid);
    await loc('#local-result[data-state=matched]').waitFor();
  }
  // The strict policy stops the original even if its own math is correct.
  // A human may confirm the receiver rule for a separate, rechecked copy.
  const conflict=makeReport(17,'policy');
  await loc('#receiver-rule').selectOption('4');
  await upload(JSON.stringify(conflict));
  await loc('#policyReview[data-state=pending]').waitFor();
  assert.match(await content('#local-status'),/Policy conflict.*matches its own/);
  assert.equal(await loc('#local-result').isVisible(),false);
  assert(await loc('#confirmPolicy').isDisabled());
  assert.equal(await loc('#localCopy').count(),0);
  await dimensions(320,'policy preview');
  await click('#acceptPolicy');await click('#confirmPolicy');
  await dimensions(320,'policy confirmed');
  const [recordFile]=await Promise.all([page.waitForEvent('download'),click('#policyRecord')]);
  const policy=JSON.parse(await readFile(await recordFile.path(),'utf8'));
  assert.deepEqual(policy.original,conflict);
  assert.equal(policy.publisher_confirmed,false);assert.equal(policy.production_action_authorized,false);
  assert.equal(policy.local.threshold,4);assert.equal(verifyClaim(policy.local,{requireV2:true}).ok,true);
  assert.deepEqual(policy.local.claim.targets,[2]);
  await click('#clear-local');
  await upload(await data('legacy-example.json'));
  await loc('#local-status.error').waitFor();
  assert.match(await content('#local-status'),/Policy conflict.*Request V2/);
  assert.equal(await loc('#policyReview').count(),0);
  await loc('#receiver-rule').selectOption('sender');
  console.log('PASS · Strict local JSON, V2 policy preview and separate confirmation, V1 blocked, no upload');
  const extreme=JSON.parse(valid);
  extreme.claim.statuses=Array(8).fill('MONITOR');
  extreme.rows=Array.from({length:8},(_,i)=>({name:String(i)+'X'.repeat(47),
    baseline:{n:1000000000,rejected:0},current:{n:1000000000,rejected:1000000000}}));
  await upload(JSON.stringify(extreme));
  await loc('#local-result[data-state=rejected]').waitFor();
  await click('.local-rows summary');
  assert.equal(await loc('#local-rows tr').count(),8);
  for(const width of [320,375,412,500,600,700,701,780,781,900,980,1024,1400]){
    await dimensions(width,'local');
    const count=await loc('#local-rows tr:first-child td:nth-child(3)').evaluate(cell=>{
      const range=document.createRange();
      range.selectNodeContents(cell);
      return {lines:range.getClientRects().length, text:cell.textContent};
    });
    assert.equal(count.text,'1,000,000,000 / 1,000,000,000');
    assert.equal(count.lines,1,'Do not split a count across lines at '+width+'px');
    if(width===320) await capture('counts-mobile');
  }
  await click('#clear-local');
  assert.equal(await loc('#local-rows tr').count(),0);
  await page.setViewportSize({width:320,height:624});
  await click('#try-wrong');
  const fix=await loc('#apply-fix').boundingBox();
  assert.ok(fix.y < (await loc('#local-paths').boundingBox()).y,'Correction before the paths on mobile');
  assert.ok(fix.y < 624,'Correction in the first mobile screen');
  await capture('file-mobile');
  assert.deepEqual(requests.slice(before),[], 'File verification must remain offline');
  await click('#public-link');
  await loc('#connect').waitFor();
  assert.equal(await loc('#local-rows tr').count(),0);
  await selection('public','3.75');
  await navigate('#local');
  assert.equal(await loc('#local-result').isVisible(),false);
  assert.equal(await loc('#claim-file').inputValue(),'');
  await navigate('#case=public&threshold=3.75');
  // Some Chrome versions refresh the same-origin favicon on hash navigation.
  // Continue rejecting queries, uploads and every other request on mode exit.
  assert.deepEqual(requests.slice(before).filter(url=>url!==caller+'/lens.svg'),[]);
  assert.equal(requests.some(url=>url.startsWith(publisher)),false);
  console.log('PASS · Offline import, balanced error, correction, download, malformed resets and mobile layout');
  await context.setOffline(false);
  await dimensions(1400,'deep link');
  approve=true;
  await click('#connect');
  await loc('#outcome[data-state=verified]').waitFor();
  approve=false;
  const strategy=JSON.parse(await content('details[data-tool=website_review_strategy] pre')).result;
  assert.deepEqual([strategy.id,strategy.threshold,strategy.verdict],['public',3.75,'MONITOR']);
  assert.match(await content('#verdict'),/Overall \+3\.51 pp falls below 3\.75 pp\. Review Brooklyn \(\+4\.34 pp\)/);
  await capture('exact-375');
  assert.match(await content('.review-scope'),/Free-text.+unverified/);
  await navigate('#case=offset&threshold=0');
  await selection('offset','0');
  assert.equal(await loc('#outcome').isVisible(),false);
  assert.equal(await loc('#receipts details').count(),0);
  // An interrupted read cannot publish stale receipts over a different case.
  let release;
  holdManifest=new Promise(resolve=>{ release=resolve; });
  approve=true;
  const pending=page.waitForRequest(publisher+'/agent-manifest.json');
  await click('#connect');
  await pending;
  await navigate('#case=drift&threshold=bad');
  release();
  holdManifest=null;
  approve=false;
  await selection('drift','');
  assert.match(await content('#status'),/valid threshold/);
  assert.equal(await loc('#outcome').isVisible(),false);
  await loc('#threshold').selectOption('2');
  await selection('drift','2');
  console.log('PASS · Exact thresholds, invalid and duplicate parameters, fresh consent and interrupted runs');
  for (const id of ['mix','drift','partial','offset','public']){
    await dimensions(1400,'home');
    await loc('#case').selectOption(id);
    approve=true;
    await click('#connect');
    await loc('#outcome[data-state=verified]').waitFor();
    approve=false;
    assert.equal(await loc('#receipts details').count(),id==='partial'?3:4);
    assert.equal(await loc('iframe').count(),0);
    if(id==='partial') continue;
    await capture(id);
    await click('#challenge');
    assert.equal(await loc('#experiment').getAttribute('data-state'),'rejected');
    const [expected,claimed]=await loc('#comparison tr:last-child td').allTextContents();
    assert.equal(claimed,expected);
    await loc('#allocation').evaluate((el,v)=>{
      el.value=v;
      el.dispatchEvent(new Event('input',{bubbles:true}));
    },{mix:8,drift:0,offset:0,public:0.125}[id]);
    assert.equal(await loc('#experiment').getAttribute('data-state'),'matched');
    for(const width of [320,390,768,781,1024,1400]) await dimensions(width,id);
    await click('#challenge');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS · Four public experiments, one withheld, independent comparison and local-only routing');
}finally{
  await browser?.close();
  await rm(stage,{recursive:true,force:true});
}
