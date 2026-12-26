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
  let approve=false;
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
      const elements=[...document.querySelectorAll('.math,.paper,table,.trip,.local-input,body')];
      return elements.filter(el=>el.clientWidth>0 && el.scrollWidth>el.clientWidth+2)
        .map(el=>[el.id||el.className||el.tagName,el.clientWidth,el.scrollWidth]);
    });
    assert.deepEqual(overflow,[],mode+' width '+width+' '+JSON.stringify(overflow));
  };
  await page.goto(caller+'/#local',{waitUntil:'networkidle'});
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await loc('#local').isVisible(),true);
  assert.equal(await loc('#connect').isVisible(),false);
  assert.equal(requests.filter(x=>x.startsWith(publisher)).length,0);
  await capture('file-start');
  const before=requests.length;
  await context.setOffline(true);
  await click('#try-wrong');
  assert.equal(await content('#local-title'),'Right total. Wrong explanation.');
  assert.equal(await loc('#local-table .mismatch').count(),4);
  assert.match(await content('#local-source'),/unverified/);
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
  const original=await data('wrong-example.json');
  await upload(original);
  await loc('#local-result[data-state=rejected]').waitFor();
  const valid=await data('example.json');
  for (const bytes of ['{"secret":"hidden"}', Buffer.of(0xff), ' '.repeat(32769)]){
    await upload(bytes);
    await loc('#local-status.error').waitFor();
    assert.equal(await loc('#local-result').isVisible(),false);
    assert.equal(await loc('#local-rows tr').count(),0);
    assert.equal((await content('body')).includes('hidden'),false);
    await upload(valid);
    await loc('#local-result[data-state=matched]').waitFor();
  }
  const extreme=JSON.parse(valid);
  extreme.rows=Array.from({length:8},(_,i)=>({name:String(i)+'X'.repeat(47),
    baseline:{n:1000000000,rejected:0},current:{n:1000000000,rejected:1000000000}}));
  await upload(JSON.stringify(extreme));
  await loc('#local-result[data-state=rejected]').waitFor();
  await click('.local-rows summary');
  assert.equal(await loc('#local-rows tr').count(),8);
  for(const width of [320,375,412,500,600,780,781,900,980,1024,1400]) await dimensions(width,'local');
  await click('#clear-local');
  assert.equal(await loc('#local-rows tr').count(),0);
  await dimensions(390,'file guide');
  await click('#try-wrong');
  await capture('file-mobile');
  assert.deepEqual(requests.slice(before),[], 'File verification must remain offline');
  await click('#public-link');
  await loc('#connect').waitFor();
  assert.equal(await loc('#local-rows tr').count(),0);
  // Some Chrome versions refresh the same-origin favicon on hash navigation.
  // Continue rejecting queries, uploads and every other request on mode exit.
  assert.deepEqual(requests.slice(before).filter(url=>url!==caller+'/lens.svg'),[]);
  assert.equal(requests.some(url=>url.startsWith(publisher)),false);
  console.log('PASS · Offline import, balanced error, correction, download, malformed resets and mobile layout');
  await context.setOffline(false);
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
