// Playwright-only local fixture. Preserve distinct browser origins, CSP, CORS,
// the actual iframe bridge and runtime. No network requests or mocked tool results.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {extname,join} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
export const clientOrigin='https://riskrca-open.vercel.app';
export const publisherOrigin='https://riskrca-publisher.vercel.app';
const types={'.mjs':'text/javascript','.js':'text/javascript','.json':'application/json',
  '.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
export async function serveOffline(page){
  const sites=new Map();
  for(const [origin,dir] of [[clientOrigin,root],[publisherOrigin,join(root,'publisher')]]){
    const config=JSON.parse(await readFile(join(dir,'vercel.json'),'utf8'));
    sites.set(origin,{dir,config});
  }
  await page.route('**/*',async route=>{
    const {origin,pathname}=new URL(route.request().url());
    const site=sites.get(origin);
    if(!site||!/^\/[\w./-]*$/.test(pathname)||pathname.includes('..'))return route.abort();
    const path=site.config.rewrites.find(rule=>rule.source===pathname)?.destination||pathname;
    const file=path.endsWith('/')?path+'index.html':path;
    const contentType=types[extname(file)];
    if(!contentType)return route.fulfill({status:404});
    const dir=/^\/(runtime\/|fonts\/|mark\.svg$)/.test(file)?root:site.dir;
    const headers={};
    for(const rule of site.config.headers){
      const prefix=rule.source.endsWith('(.*)') && pathname.startsWith(rule.source.slice(0,-4));
      if(rule.source===pathname||prefix)
        for(const {key,value} of rule.headers)headers[key]=value;
    }
    try{return await route.fulfill({status:200,contentType,headers,body:await readFile(join(dir,file))});}
    catch(e){if(e.code==='ENOENT')return route.fulfill({status:404});throw e;}
  });
}
