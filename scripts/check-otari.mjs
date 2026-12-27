// Reproduce the browser's CORS negotiation. Never send a credential or model message.
// Independent from the official Stage 1 checker, which applies its own network policy.
import {readFileSync} from 'node:fs';
import {lookup} from 'node:dns/promises';
import assert from 'node:assert/strict';

const {llm_router:router}=JSON.parse(readFileSync(new URL('../agent-manifest.json',import.meta.url)));
const endpoint='https://api.otari.ai/api/v1';
assert.equal(router.base_url,endpoint);
assert.equal(router.byok_router,endpoint);
assert.equal(router.mock,false);
const origin='https://riskrca-open.vercel.app';
const url=new URL(endpoint+'/chat/completions');
const addresses=await lookup(url.hostname,{all:true});
if(addresses.some(({address})=>/^198\.(18|19)\./.test(address))){
  console.warn('Local DNS uses a benchmarking address. Run the original checker on a network with public DNS, such as the release workflow. Keep the address guard enabled.');
}
const response=await fetch(url,{method:'OPTIONS',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(15000),
  headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'}});
const h=response.headers;
const tokens=name=>(h.get(name)||'').toLowerCase().split(',').map(v=>v.trim());
assert.ok(response.ok,'Preflight failed with HTTP '+response.status);
assert.ok(['*',origin].includes(h.get('access-control-allow-origin')),'Application origin rejected');
assert.ok(tokens('access-control-allow-methods').includes('post'),'POST not allowed');
for(const item of ['authorization','content-type']){
  assert.ok(tokens('access-control-allow-headers').includes(item),'Header not allowed: '+item);
}
console.log('PASS · Otari HTTP '+response.status+' · CORS allows POST with authorization and content-type from '+origin);
console.log('Preflight only. No API key, prompt or inference request was sent.');
