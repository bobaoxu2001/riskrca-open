import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {serveOffline,clientOrigin,publisherOrigin} from './exchange-offline.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
export const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),root,root+'../frontend/']}));
export {clientOrigin};
export const live=process.argv.includes('--live');
export async function serveSites(page){
 await serveOffline(page);
 for(const [domain,dir] of [[publisherOrigin,'publisher'],['https://riskrca-review.vercel.app','reviewer']]){
  const headers=JSON.parse(await readFile(root+dir+'/vercel.json')).headers;
  await page.route(domain+'/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(!path.startsWith('/records/')&&path!=='/claim.mjs')return route.fallback();
   const f=path.startsWith('/records/runtime/')?path.slice(8):dir+path;
   if(!/^[\w.\/-]+$/.test(f)||f.includes('..'))return route.abort();
   const ctype={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json'}[extname(f)];
   const h=Object.fromEntries(headers.filter(v=>v.source===path||(v.source.endsWith('(.*)')&&path.startsWith(v.source.slice(0,-4)))).flatMap(v=>v.headers.map(o=>[o.key,o.value])));
   await route.fulfill({body:await readFile(root+f),contentType:ctype,headers:h});
  });
 }
}
