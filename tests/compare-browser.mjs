// Browser checks use actual modules, receipts and the hosted publisher only under --live.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {serveOffline,clientOrigin as site,publisherOrigin} from './exchange-offline.mjs';
const require=createRequire(import.meta.url),root=fileURLToPath(new URL('../',import.meta.url));
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),root,join(root,'../frontend/')]}));
const browser=await chromium.launch({channel:'chrome'});
const live=process.argv.includes('--live'),pics=process.env.REVIEW_PICTURES;
try {
 const p=await browser.newPage({viewport:{width:1380,height:970},serviceWorkers:'block',reducedMotion:'reduce'});
 if(!live)await serveOffline(p);
 const requests=[],errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('request',r=>requests.push(r.url()));
 const snap=async(name,top=true)=>{
   await p.evaluate(async up=>{await document.fonts.ready;if(up)scrollTo(0,0)},top);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow');
   if(pics){await mkdir(pics,{recursive:true});await p.mouse.move(0,0);await p.screenshot({path:join(pics,name+'.png')})}
 };
 await p.goto(site+'/compare/');
 await p.waitForSelector('#cards button');await snap('choose');
 assert.equal(requests.filter(u=>u.startsWith(publisherOrigin)).length,0);
 await p.click('#connect');
 await p.waitForSelector('#receipts',{timeout:32000});
 await p.click('#cards article:nth-child(2) button');
 await snap('compare');
 assert.match(await p.innerText('#summary'),/picked B.*Report A.*Queue 2/);
 assert.equal(await p.locator('.verdict').count(),3);
 const receipts=await p.locator('#proof pre').allTextContents();
 assert.equal(new Set(receipts.map(x=>JSON.parse(x).requestId)).size,3);
 await p.click('#receipts > summary');await p.click('#expand-0');
 await p.locator('#receipts').scrollIntoViewIfNeeded();await snap('receipts',false);
 for(const width of [320,390,768,960,1400]){
   await p.setViewportSize({width,height:900});await snap('trio-'+width);
 }
 assert.equal(await p.getAttribute('#again','href'),'../blind/');await p.fill('#sample','8314');assert.equal(await p.isVisible('#review'),false);
 await p.click('#connect');await p.waitForSelector('#receipts');
 await p.click('#reveal');assert.equal(await p.locator('.accept').count(),1);
 await p.fill('#sample','10000');assert(await p.isDisabled('#connect'));assert(await p.isHidden('#report, #review'));
 await p.fill('#sample','9999');
 if(!live){
   await p.route(publisherOrigin+'/**',async r=>{await new Promise(res=>setTimeout(res,130));await r.fallback().catch(()=>{})});
   await p.click('#connect');await p.click('#cancel');assert(await p.isHidden('#review'));assert.match(await p.innerText('#status'),/Stopped/);
 }
 await p.goto(site+'/integration/');
 await p.click('#test');assert.match(await p.innerText('#result'),/Return for correction/);
 await snap('integration');
 await p.click('#fix');assert.match(await p.innerText('#result'),/Checked copy ready/);assert(await p.isVisible('#save2'));
 await p.selectOption('#cutoff','3');assert(await p.isHidden('#save2'));await p.click('#test');assert.match(await p.innerText('#result'),/Confirm the cutoff/);assert(await p.isDisabled('#fix'));
 await p.fill('#csv','empty');await p.click('#test');assert(await p.isDisabled('#save'));assert(await p.isDisabled('#fix'));
 await p.click('#new');await p.click('#test');assert(await p.isEnabled('#save'));
 await p.setViewportSize({width:320,height:840});await snap('integration-mobile');
 assert.deepEqual(errors,[]);
 assert(requests.every(u=>[site,publisherOrigin,'null'].includes(new URL(u).origin)));
 console.log('PASS | '+(live?'live':'offline')+' | receipt binding, correction, challenge link, sample validation, responsive layout, CSV import and policy stop');
}finally{await browser.close()}
