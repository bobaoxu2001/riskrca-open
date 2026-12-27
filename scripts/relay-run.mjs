// One frozen crossover with a separate public walkthrough. No network calls.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {weights,startMLX} from './mission-mlx.mjs';
import {buildCases} from './relay-cases.mjs';
import {arms,plan,instructions} from '../relay/planning.mjs';
import {assess,summarize} from '../relay/score.mjs';
import {names} from '../inquiry/review.mjs';
globalThis.fetch=()=>{throw new Error('Network disabled.');};
const root=new URL('../',import.meta.url);
const get=p=>readFileSync(new URL(p,root));
const digest=raw=>createHash('sha256').update(raw).digest('hex');
const cases=JSON.parse(get('relay/cases.json'));
assert.deepEqual(cases,buildCases());
assert.equal(cases.length,31);
assert.equal(new Set(cases.map(c=>c.note)).size,31);
assert.deepEqual(JSON.parse(get('relay/briefs.json')),cases.map(({id,note,cache,versions})=>({id,note,cache,versions})));
const records={};
for(const name of names){
  records[name]=JSON.parse(get('relay/records/'+name+'.json'));
  assert.deepEqual(records[name],Object.fromEntries(cases.map(c=>[c.id,c.latest[name]])));
}
const paths=['scripts/relay-run.mjs','scripts/relay-cases.mjs','scripts/model-worker.py','scripts/mission-mlx.mjs',
 'relay/cases.json','relay/briefs.json',...names.map(n=>'relay/records/'+n+'.json'),'relay/planning.mjs','relay/score.mjs',
 'inquiry/review.mjs','inquiry/notes.mjs','exchange/validator.mjs',
 'runtime/runner.js','runtime/kernel.js','runtime/actions.js','runtime/trace.js'];
const spec={schema:'relay.paired.v1',model:'mlx-community/Qwen3-4B-Instruct-2507-4bit',
  revision:'50d427756c6b1b2fe0c0a10f67fbda1fc8e82c1b',weights,instructions,arms,
  sample:'Case 1 is a separate demo. Test 2–31 only, rotating the order of the five strategies. One attempt each.',
  primary:'Success requires the requested reads, exact guarded action including queue order, and DONE. Ambiguous requests require ASK before any reads. Extra reads reduce minimal success only.',
  secondary:'Wrong releases, unnecessary holds, missing reads, extra reads, clarifications, failures, document count, tokens and local trial time.',
  routing:'Frozen earlier keyword router. Hybrid escalates only ASK to Qwen. Independent model arm runs Qwen on all notes. The structured comparator reads only advanced source revisions. All reads all three.',
  inputs:'Planner sees note plus typed receipts only. Structured comparator alone sees source revision metadata. Receiver requires fresh values for outdated sources. The labels are reserved for scoring.',
  files:Object.fromEntries(paths.map(p=>[p,digest(get(p))]))};
const path='relay/freeze.json';
if(process.argv[2]==='--freeze'){
  writeFileSync(new URL(path,root),JSON.stringify({frozenAt:new Date().toISOString(),spec},null,2)+'\n',{flag:'wx'});
  console.log(digest(get(path)));
  process.exit(0);
}
const lock=get(path);
assert.deepEqual(JSON.parse(lock).spec,spec);
const mlx=await startMLX(process.argv[2]);
const output={schema:spec.schema,freezeSHA256:digest(lock),model:mlx.model,node:process.version,startedAt:new Date().toISOString(),trials:[]};
try{
  for(const [i,card] of cases.entries()){
    const shift=i%arms.length,t={id:card.id};
    for(const arm of [...arms.slice(shift),...arms.slice(0,shift)]){
      t[arm]=await plan({note:card.note,arm,versions:card.versions,read:name=>records[name][card.id],generate:mlx.generate});
    }
    if(i===0)output.demo=t;else output.trials.push(t);
    const detail=r=>[r.route,r.answer??r.error,r.receipts.map(s=>s.name).join('/'),assess(card,r).code].join(' ');
    console.error(card.id,detail(t.model),'|',detail(t.hybrid));
    if(process.argv[3])writeFileSync(process.argv[3],JSON.stringify(output,null,2)+'\n');
  }
  output.finishedAt=new Date().toISOString();
  output.totals=summarize(cases,output.trials);
  console.log(JSON.stringify(output,null,2));
}finally{mlx.close();}
