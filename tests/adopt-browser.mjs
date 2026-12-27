// Browser and JS interoperability, using isolated origins. No participant data.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {makeClaim} from '../adopt/connector.mjs';
const require=createRequire(import.meta.url),root=fileURLToPath(new URL('../',import.meta.url));
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),root,join(root,'../frontend/')]}));
const browser=await chromium.launch(process.argv.includes('--chrome')?{channel:'chrome'}:{});
const pics=process.env.RISK_CAPTURE;
if(pics)await mkdir(pics,{recursive:true});
try{
 const page=await browser.newPage({serviceWorkers:'block',reducedMotion:'reduce'});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6000);
 await page.route('**/*',route=>{
  const url=new URL(route.request().url()), local=url.origin==='https://second.test';
  if(![local,'https://first.test'===url.origin].some(Boolean)||!/^\/[a-zA-Z0-9./_-]*$/.test(url.pathname)||url.pathname.includes('..')||route.request().method()!=='GET'){
   errors.push(url.origin);return route.abort();
  }
  let file=url.pathname.slice(1);
  if(file===''||file.endsWith('/'))file+='index.html';
  // Mirror the shared policy module copied by build-reviewer.mjs.
  if(local&&file!=='exchange/receipt.mjs'&&!/^(fonts|runtime)\//.test(file))file='reviewer/'+file;
  return route.fulfill({path:join(root,file),contentType:/\.m?js$/.test(file)?'text/javascript':undefined});
 });
 const snap=async name=>{await page.evaluate(()=>document.fonts.ready);
   if(pics)await page.screenshot({path:join(pics,name+'.png')});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Overflow '+name);};
 for(const width of [320,390,768,1024,1450]){
  await page.setViewportSize({width,height:width<700?870:920});
  await page.goto('https://first.test/');
  await page.waitForSelector('#dispatchStart');await snap('home-'+width);
  assert((await page.locator('#dispatchStart').boundingBox()).y<590);
  assert(await page.evaluate(()=>document.querySelector('#dispatchStart').href==='https://first.test/exchange/'));
  await page.goto('https://first.test/adopt/');
  await snap('adopt-'+width);
 }
 for(const [i,n] of [1e9,100000000,180000000,1e9,100000000,99999999].entries())await page.locator('input').nth(i).fill(String(n));
 assert.match(await page.innerText('#claim'),/3[.]99999995 pp/);
 await page.reload();
 await page.locator('input').nth(0).fill('1');
 assert(await page.isDisabled('#exportPacket'));
 await page.locator('input').nth(0).fill('8000');
 const [d]=await Promise.all([page.waitForEvent('download'),page.click('#exportPacket')]);
 const packet=JSON.parse(await readFile(await d.path(),'utf8'));
 assert.deepEqual(packet,makeClaim({queues:[[8000,960,1200],[2000,160,360]],assigned:1}));
 await page.goto('https://second.test/#local');
 await page.selectOption('#receiver-rule','4');
 await page.locator('#claim-file').setInputFiles(await d.path());
 await page.waitForSelector('#local-result[data-state="rejected"]');
 assert.match(await page.innerText('#local-signal'),/6\/8/);await snap('import-rejected');
 await page.click('#apply-fix');await page.waitForSelector('#local-result[data-state="matched"]');
 await snap('import-corrected');
 await page.locator('#claim-file').setInputFiles({name:'other.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...packet,threshold:3}))});
 await page.waitForSelector('#local-status.error');
 assert.match(await page.innerText('#local-status'),/Policy conflict/);
 assert(await page.isHidden('#local-result'));
 await d.delete();assert.deepEqual(errors,[]);
 console.log('PASS · first screen CTA and developer kit 320–1450 px · local file transfer 6/8 to 8/8 · receiving policy rejects a mismatched threshold');
}finally{await browser.close()}
