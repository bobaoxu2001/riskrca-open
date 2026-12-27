import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {chromium,serveSites,live,clientOrigin} from './shift-sites.mjs';

const review='https://riskrca-review.vercel.app',start=review+'/request/';
const browser=await chromium.launch({channel:'chrome'});
const root=new URL('../',import.meta.url);
async function reviewerFiles(page){
  await serveSites(page);
  const config=JSON.parse(await readFile(new URL('reviewer/vercel.json',root)));
  await page.route(review+'/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.startsWith('/records/')||path==='/claim.mjs')return route.fallback();
    if(path.includes('..')||!/^\/[\w.\/-]*$/.test(path))return route.abort();
    const headers=Object.fromEntries(config.headers.filter(h=>h.source===path||
      h.source.endsWith('(.*)')&&path.startsWith(h.source.slice(0,-4))).flatMap(h=>h.headers.map(v=>[v.key,v.value])));
    const local=/^\/(runtime|fonts)\//.test(path)||path==='/exchange/receipt.mjs';
    const file=(local?'':'reviewer')+path+(path.endsWith('/')?'index.html':'');
    const contentType={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.woff2':'font/woff2','.css':'text/css','.svg':'image/svg+xml'}[extname(file)];
    await route.fulfill({body:await readFile(new URL(file.replace(/^\//,''),root)),contentType,headers});
  });
}
try{
  const p=await browser.newPage({serviceWorkers:'block',viewport:{width:1230,height:900}});
  if(!live)await reviewerFiles(p);
  const errors=[],requests=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>requests.push(r.url()));
  const wait=async state=>{
    await p.waitForSelector('#decision[data-state="'+state+'"],#decision[data-state="error"]',{timeout:live?90000:12000});
    assert.equal(await p.getAttribute('#decision','data-state'),state,await p.innerText('#decision')+' '+errors);
  };
  const launch=async id=>{
    await p.goto(start);
    await p.selectOption('#shift-picker',String(id));
    await p.click('#request-shift');
    await wait('ready');
    const url=new URL(p.url());
    assert.equal(url.origin,clientOrigin);assert.equal(url.search,'?case='+id);
    assert.match(url.hash,/^#second-look=[a-f0-9-]{36}$/);
    assert(await p.isHidden('#return-shift'));
    return url.hash.split('=')[1];
  };
  const returned=async state=>{
    await p.waitForSelector('#shift-result[data-state="'+state+'"]',{timeout:live?25000:6000});
    assert.equal(p.url(),start);
  };
  for(const id of [1,20]){
    const token=await launch(id);
    await p.click('#start');
    if(id===1){
      await wait('ask');assert(await p.isHidden('#return-shift'));
      await p.click('#clarify');
    }
    await wait('done');assert(await p.isVisible('#return-shift'));
    assert.equal(new URL(p.url()).origin,clientOrigin);
    await p.click('#return-shift');await returned('verified');
    assert.match(await p.textContent('#shift-result'),new RegExp('Shift '+id+' · Queue 2 confirmed'));
    assert.match(await p.textContent('#shift-result'),/unsigned/);
    assert(!requests.some(url=>url.includes(token)));
    for(const width of [320,1024]){
      await p.setViewportSize({width,height:910});
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    console.log('PASS shift',id,'explicit return, tab match and independent arithmetic.');
  }
  await launch(10);await p.click('#start');await wait('hold');
  assert(await p.isHidden('#return-shift'));
  if(!live){
    await launch(1);await p.selectOption('#case','20');await wait('ready');
    await p.click('#start');await wait('done');assert(await p.isHidden('#return-shift'));
    await p.goto(clientOrigin+'/relay/?case=20');await wait('ready');
    await p.click('#start');await wait('done');assert(await p.isHidden('#return-shift'));
    const token=await launch(20);
    const doc=JSON.parse(await readFile(new URL('reviewer/records/files/20-review.json',root)));
    const {independent}=await import('../reviewer/records/site-actions.js');
    const decision=independent(doc.value);
    const response={request:token,id:20,series:doc.series,version:doc.version,facts:doc.value,decision};
    const link=body=>start+'#shift-result='+encodeURIComponent(JSON.stringify(body));
    await p.goto(link({...response,decision:{...decision,targets:[1]}}));
    await returned('rejected');
    await p.goto(clientOrigin+'/relay/');await p.goto(link(response));await returned('rejected');
    const second=await launch(20);
    await p.goto(link({...response,request:second,facts:{...doc.value,counts:[10000,12000,10000,8000]}}));
    await returned('rejected');
    console.log('PASS mismatched shift, unrequested return, altered targets, reused request, changed evidence.');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS missing source held without return. Mode',live?'live':'offline');
}finally{await browser.close();}
