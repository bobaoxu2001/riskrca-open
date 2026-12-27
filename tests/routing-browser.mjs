// Isolated exercise QA. These generated responses are never participant data.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {score} from '../trial/design.mjs';
const require=createRequire(import.meta.url),root=fileURLToPath(new URL('../',import.meta.url));
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),root,join(root,'../frontend/')]}));
const browser=await chromium.launch(process.argv.includes('--chrome')?{channel:'chrome'}:{});
try{
 const page=await browser.newPage({serviceWorkers:'block'});
 const errs=[];
 page.on('pageerror',e=>errs.push(e.message));page.setDefaultTimeout(3500);
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='https://routing.test'||!/^\/[a-zA-Z0-9./_-]+$/.test(url.pathname)||url.pathname.includes('..')||route.request().method()!=='GET'){
   errs.push(url.origin);return route.abort();
  }
  const file=url.pathname==='/trial/'?'trial/index.html':url.pathname.slice(1);
  return route.fulfill({path:join(root,file),contentType:/\.mjs$/.test(file)?'text/javascript':undefined});
 });
 for(const width of [320,390,1280]){
  await page.setViewportSize({width,height:820});
  await page.goto('https://routing.test/trial/');
  const fit=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await fit();await page.click('#begin');
  for(let i=0;i<10;i++){
   await fit();
   assert(await page.isDisabled('#submit'));
   await page.locator('input').nth(i%3).check();await page.click('#submit');
  }
  await fit();
  const [d]=await Promise.all([page.waitForEvent('download'),page.click('#download')]);
  const result=JSON.parse(await readFile(await d.path(),'utf8'));
  assert.equal(score(result).length,10);
  await d.delete();
 }
 assert.deepEqual(errs,[]);
 console.log('PASS · local-only simulated QA · 320, 390 and 1280 px · submit and score anonymous file · test exports discarded');
}finally{await browser.close()}
