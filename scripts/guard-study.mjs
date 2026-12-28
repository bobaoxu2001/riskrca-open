// Freeze, run once with local MLX, then replay using the exact same scoring and version guard.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {cases} from './guard-cases.mjs';
import {startMLX,weights} from './mission-mlx.mjs';
import {evaluate} from '../relay/score.mjs';
import {plan,recorded,outdated} from '../relay/planning.mjs';
import {finishPlan} from '../relay/guard.mjs';
globalThis.fetch=()=>{throw Error('Offline experiment')};
const url=f=>new URL('../'+f,import.meta.url);
const json=f=>JSON.parse(readFileSync(url(f)));
const hash=f=>createHash('sha256').update(readFileSync(url(f))).digest('hex');
const lock='data/guard-design.json',trace='data/guard-trials.json';
const phases=['keyword','gateVersions','hybrid','keywordUnion','hybridUnion'];
const files=['scripts/guard-study.mjs','scripts/guard-cases.mjs','scripts/mission-mlx.mjs','scripts/model-worker.py','relay/planning.mjs','relay/guard.mjs','relay/score.mjs','inquiry/notes.mjs','inquiry/review.mjs','exchange/validator.mjs','runtime/runner.js'];
const design={weights,phases,hashes:Object.fromEntries(files.map(f=>[f,hash(f)])),
  population:'All 36 new synthetic handovers. No walkthrough or previous cases. Each note scored once.',
  primary:'Full task success under the existing relay scorer. A correct hold alone cannot cover missing requested reads.',
  secondary:'Exact action, minimal reads, wrong releases, unnecessary holds, evidence reads, clarifications and model use.',
  procedure:'Run keyword and hybrid against the same documents. Reuse those decisions to isolate revision checking. Version gate retains keyword ASK and otherwise reads changed fields. Both union variants keep ASK, and fill stale records only after DONE. No per-case tuning.'};
assert.equal(cases.length,36);
const sentences=new Set(json('relay/cases.json').map(c=>c.note));
for(const c of cases){assert(!sentences.has(c.note));sentences.add(c.note)}
if(process.argv[2]==='--freeze'){
 writeFileSync(url(lock),JSON.stringify({lockedAt:new Date().toISOString(),design},null,2)+'\n',{flag:'wx'});
 console.log(hash(lock));process.exit(0);
}
assert.deepEqual(json(lock).design,design);
const fresh=process.argv[2]==='--run';
const old=fresh?null:json(trace);
const mlx=fresh?await startMLX(process.argv[3]):null;
const log={design:hash(lock),model:fresh?mlx.model:old.model,started:fresh?new Date().toISOString():old.started,rows:[]};
assert.equal(log.model.weightsSHA256,weights);
const totals=Object.fromEntries(phases.map(a=>[a,{success:0,correct:0,minimal:0,wrongRelease:0,unnecessaryHold:0,reads:0,ask:0,inference:0,failures:[]}]));
try{
 for(const card of cases){
  const {note,versions,id}=card;
  const row={id},read=k=>card.latest[k];
  for(const arm of ['keyword','hybrid']){
    const prior=old?.rows[id-1]?.[arm];
    const generate=fresh?mlx.generate:prior.route==='model'?recorded(prior):undefined;
    const initial=await plan({note,versions,arm,read,generate});
    delete initial.elapsedMs;
    if(initial.error===undefined)delete initial.error;
    row[arm]=initial;
    row[arm+'Union']=(await finishPlan(card,initial,{read})).run;
  }
  const fields=outdated(versions);
  row.gateVersions=row.keyword.answer==='DONE'?{...row.keyword,receipts:fields.map(name=>({name,value:read(name)})),reads:fields.length}:row.keyword;
  for(const arm of phases){
   const grade=evaluate(card,row[arm]),total=totals[arm];
   if(!grade.success)total.failures.push(id);
   for(const k of Object.keys(total))if(k!=='failures')total[k]+=grade[k];
  }
  // Store the two raw sequences. The other three are derived on every replay.
  log.rows.push({id,keyword:row.keyword,hybrid:row.hybrid});
 }
 log.totals=totals;
 if(fresh)writeFileSync(url(trace),JSON.stringify(log,null,2)+'\n',{flag:'wx'});
 else assert.deepEqual(log,old);
 for(const a of phases)console.log(a,JSON.stringify(totals[a]));
}finally{mlx?.close()}
