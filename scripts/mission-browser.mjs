// One isolated browser process for verified cross-origin MLX trials. No API key,
// local web server, model endpoint, storage profile or remote inference.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {startMLX} from './mission-mlx.mjs';
import {digest,root} from './mission-design.mjs';
import {publisher,scenarios} from '../mission/remote.mjs';
const [mode,dir,save]=process.argv.slice(2);
if(mode!=='--live'||!dir)throw new Error('Pass --live and the local MLX directory to authorize the six fixed public reads.');
const local='https://local-investigation.test';
const sources=['scripts/mission-browser.mjs','scripts/mission-mlx.mjs','scripts/model-worker.py','mission/remote.mjs',
  'mission/graph.mjs','exchange/peer.mjs','exchange/validator.mjs','exchange/audit.mjs',
  'runtime/action-transport.js','runtime/actions.js','runtime/runner.js','runtime/kernel.js','runtime/remote.js','evidence.mjs'];
const sha256=Object.fromEntries(sources.map(file=>[file,digest(readFileSync(new URL(file,root)))]));
const require=createRequire(import.meta.url),folder=fileURLToPath(root);
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),folder,join(folder,'../frontend/')]}));
const browser=await chromium.launch({channel:'chrome'});
const page=await browser.newPage({serviceWorkers:'block'});
let allowed=false,requests=[],blocked=0;
await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),path=url.pathname;
  if(req.method()==='GET'&&url.origin===local&&/^\/[\w./-]+$/.test(path)&&!path.includes('..')){
    if(path==='/mission/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Local MLX</title>'});
    if(/\.m?js$/.test(path))return route.fulfill({path:join(folder,path),contentType:'text/javascript'});
  }
  if(allowed && req.method()==='GET'&&url.origin===publisher&&!url.search){
    requests.push(path);
    return route.continue();
  }
  blocked++;
  return route.abort();
});
const {model,generate,close}=await startMLX(dir);
try {
  await page.exposeBinding('localInvestigator',async({frame},payload)=>{
    if(frame!==page.mainFrame()||frame.url()!==local+'/mission/'||!allowed)throw new Error('Unexpected caller.');
    return generate(payload);
  });
  await page.goto(local+'/mission/');
  const output={schema:'dispatch.browser.v1',startedAt:new Date().toISOString(),publisher,model,
    client:'local project files in isolated Chrome',chrome:browser.version(),sha256,trials:[]};
  async function exercise(selection,consent){
    return page.evaluate(async({selection,consent})=>{
      const {remoteInvestigation,checkRun}=await import('./remote.mjs');
      try {
        const run=await remoteInvestigation({selection,consent,generate:window.localInvestigator,
          signal:AbortSignal.timeout(70000)});
        return {run,guard:checkRun(run,selection)};
      } catch(e){return {error:e.name};}
    },{selection,consent});
  }
  const declined=await exercise(scenarios[0],false);
  if(declined.error!=='AbortError'||requests.length||blocked)throw new Error('Permission boundary failed.');
  output.requestsBeforeConsent=0;
  for(const selection of scenarios){
    allowed=true;requests=[];
    const observed=await exercise(selection,true);
    allowed=false;
    const trial={...selection,...observed,requests:[...requests]};
    output.trials.push(trial);
    console.error(selection.sample,selection.mode,trial.run?.answer,trial.run?.error||trial.error||'ok',
      trial.run?.steps?.filter(s=>s.requested).map(s=>s.requested).join(','),trial.guard?.outcome,requests.length);
    if(save)writeFileSync(save,JSON.stringify(output,null,2)+'\n');
    if(blocked)throw new Error('Unexpected network traffic.');
  }
  output.finishedAt=new Date().toISOString();
  console.log(JSON.stringify(output,null,2));
} finally {close();await browser.close();}
