import {readFileSync,writeFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {design,digest,root} from './mission-design.mjs';
import {startMLX} from './mission-mlx.mjs';
import {investigateAssignment} from '../mission/graph.mjs';
import {fieldDecision,guardDecision} from '../mission/score.mjs';
globalThis.fetch=()=>{throw new Error('Network disabled.');};
const path=new URL('mission/freeze.json',root);
const frozen=design();
if(process.argv[2]==='--freeze'){
  writeFileSync(path,JSON.stringify({frozenAt:new Date().toISOString(),design:frozen},null,2)+'\n',{flag:'wx'});
  console.log(digest(readFileSync(path)));
  process.exit(0);
}
const lock=readFileSync(path);
if(!isDeepStrictEqual(JSON.parse(lock).design,frozen))throw new Error('Source changed after freeze.');
const startedAt=new Date().toISOString();
const {model,generate,close}=await startMLX(process.argv[2]);
const output={schema:frozen.schema,startedAt,freezeSHA256:digest(lock),node:process.version,model,trials:[]};
const measure=fn=>{
  const start=performance.now(),answer=fn();
  return {answer,elapsedMs:+(performance.now()-start).toFixed(4)};
};
try {
  for(const [i,{sample,mode,packet,expected}] of frozen.cards.entries()){
    const trial={sample,mode,expected,fields:measure(()=>fieldDecision(packet)),guard:measure(()=>guardDecision(packet))};
    for(const arm of i%2?['first','free']:['free','first']){
      trial[arm]=await investigateAssignment({packet,overallFirst:arm==='first',generate});
    }
    output.trials.push(trial);
    console.error(i+1,sample,mode,[trial.fields,trial.free,trial.first,trial.guard].map(a=>
      a.error?'!':a.answer===expected?'+':'-').join(''),trial.free.steps.filter(s=>s.tool).map(s=>s.role).join(',')||'no reads');
    if(process.argv[3])writeFileSync(process.argv[3],JSON.stringify(output,null,2)+'\n');
  }
  output.finishedAt=new Date().toISOString();
  console.log(JSON.stringify(output,null,2));
} finally {close();}
