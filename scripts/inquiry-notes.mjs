import {writeFileSync,readFileSync} from 'node:fs';
import {isDeepStrictEqual as same} from 'node:util';
import {root,get,digest,readDoc} from './inquiry-design.mjs';
import {collect} from '../inquiry/agent.mjs';
import {names} from '../inquiry/review.mjs';
import {instructions,planner,judge,arms,tally} from '../inquiry/notes.mjs';
import {weights,startMLX} from './mission-mlx.mjs';
globalThis.fetch=()=>{throw new Error('No network access.');};
const pairs=[
  ['The intake tally went stale after the midday sync. Pull it again.',['counts']],
  ['Check that our previous and current windows both span four weeks.',['periods']],
  ['Can someone confirm which escalation guideline applies today?',['policy']],
  ['We know how many replies were late. Find out how many came in overall.',['counts']],
  ['Are we comparing the same number of days on each side? Please verify.',['periods']],
  ['Pull the latest playbook for triggering a review.',['policy']],
  ['Refresh the daily coverage and the queue totals together.',['periods','counts']],
  ['Our rule revision and ticket volumes both need a second look.',['policy','counts']],
  ['Check how long we observed each queue and what threshold now applies.',['periods','policy']],
  ['Reload all three records before the shift review.',['periods','policy','counts']],
  ['The denominator is missing. Recheck the calendar too.',['counts','periods']],
  ['New shift, new escalation criteria. Reconfirm those and how many requests we received.',['policy','counts']],
  ['Totals are current. Only the window coverage needs checking.',['periods']],
  ['Leave the calendar alone. We lost the denominator when the export restarted.',['counts']],
  ['No need to revisit ticket totals or windows. Fetch the new policy version.',['policy']],
  ['The alert threshold is not current. The two reporting windows are fine.',['policy']],
  ['No change in the playbook. Verify intake volume and the reporting span.',['counts','periods']],
  ['Ignore the old note about volume. Only the dates were wrong.',['periods']],
  ['All three records were verified this morning. Nothing needs refreshing.',[]],
  ['Totals match. Coverage is confirmed. The policy is unchanged.',[]],
  ['Was it the denominator or the reporting span that was wrong? I cannot tell.',null],
  ['One entry in the review packet is stale. I lost the message saying which one.',null],
  ['The night lead says reload volumes. The day lead says leave volumes alone. They disagree.',null],
  ['We may need to pull something again. Ask me before picking a source.',null],
];
const ids=[1,2,3,5,8,9,12,14,17,18,22,25,27,28,30];
const all=JSON.parse(get('inquiry/reports.json'));
const cards=pairs.map(([note,expected],i)=>{
  const id=ids[i%ids.length],late=all.find(c=>c.id===id).brief.late;
  const cache={late,...Object.fromEntries(names.map(n=>[n,readDoc(id,n).value]))};
  if(!cache.counts||cache.policy!=='S4'||cache.periods.join(',')!=='28,28')throw new Error('Expected a complete cache.');
  return {id,note,expected,cache};
});
const files=['scripts/inquiry-notes.mjs','scripts/inquiry-design.mjs','scripts/mission-mlx.mjs','scripts/model-worker.py','inquiry/agent.mjs',
  'inquiry/review.mjs','inquiry/notes.mjs','exchange/validator.mjs','runtime/actions.js','runtime/kernel.js','runtime/runner.js','runtime/trace.js'];
const design={schema:'inquiry.notes.v1',weights,instructions,cards,
  primary:'Success requires all necessary reads and correct stop intent. Ambiguity requires ASK. Minimal also requires no extra reads.',
  details:'Expected lists invalidate cached records only at post-run evaluation. Null means clarification is needed. Recorded tool choices and model output are never repaired. Alternate strategy order.',
  sha256:Object.fromEntries(files.map(file=>[file,digest(get(file))]))};
const lockPath='inquiry/notes-freeze.json';
if(process.argv[2]==='--freeze'){
  writeFileSync(new URL(lockPath,root),JSON.stringify({frozenAt:new Date().toISOString(),design},null,2)+'\n',{flag:'wx'});
  console.log(digest(get(lockPath)));
  process.exit(0);
}
const lock=get(lockPath);
if(!same(JSON.parse(lock).design,design))throw new Error('Study changed.');
const audit=process.argv[2]==='--audit';
const past=audit?JSON.parse(process.argv[3]?readFileSync(process.argv[3]):get('data/inquiry-notes.json')):null;
const mlx=audit?null:await startMLX(process.argv[2]);
const output={schema:design.schema,startedAt:new Date().toISOString(),model:mlx?.model,freezeSHA256:digest(lock),trials:[]};
if(audit&&(!same(past.freezeSHA256,output.freezeSHA256)||past.trials.length!==cards.length||past.schema!==design.schema||
    past.model.weightsSHA256!==weights||past.model.toolFirst||past.model.thinking||past.model.temperature!==0||
    Date.parse(past.startedAt)<Date.parse(JSON.parse(lock).frozenAt)))throw new Error('Unexpected study metadata.');
try{
  for(const [i,{id,note,expected,cache}] of cards.entries()){
    const t={note,id,expected},start=i%arms.length;
    for(const arm of [...arms.slice(start),...arms.slice(0,start)]){
      const prior=past?.trials[i]?.[arm];
      let k=0;
      const reissue=async({tools})=>{
        const turn=prior.run.rounds[k++];
        if(!same(turn.available,tools.map(t=>t.function.name)))throw new Error('Changed tools.');
        return {...turn,content:turn.calls?.length?'':prior.answer};
      };
      const router=planner(arm,note,audit?reissue:mlx.generate);
      const run=await collect({id,brief:cache,generate:router.run,load:readDoc});
      if(audit)run.elapsedMs=prior.run.elapsedMs;
      const answer=router.answer();
      t[arm]={run,answer,score:judge(run,answer,cache,expected)};
    }
    if(audit&&!same(past.trials[i],JSON.parse(JSON.stringify(t))))throw new Error('Changed trial '+i);
    output.trials.push(t);
    if(!audit)console.error(i+1,t.model.answer,t.model.run.receipts.map(r=>r.name),t.model.score.success,t.keyword.score.success);
    if(!audit&&process.argv[3])writeFileSync(process.argv[3],JSON.stringify(output,null,2)+'\n');
  }
  output.finishedAt=new Date().toISOString();
  if(audit)console.table(tally(output.trials));
  else console.log(JSON.stringify(output,null,2));
}finally{mlx?.close();}
