import {writeFileSync} from 'node:fs';
import {isDeepStrictEqual as same} from 'node:util';
import {startMLX} from './mission-mlx.mjs';
import {root,get,design,digest,documentPath,readDoc} from './inquiry-design.mjs';
import {collect,scripted} from '../inquiry/agent.mjs';
import {metrics,labels} from '../inquiry/score.mjs';

globalThis.fetch=()=>{throw new Error('No network access.');};
const spec=design();
const lockPath='inquiry/freeze.json';
const visible=spec.cards.map(({id,brief})=>({id,brief}));
const write=(path,value)=>writeFileSync(new URL(path,root),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
if(process.argv[2]==='--freeze'){
  for(const {id,docs} of spec.cards)for(const doc of docs)write(documentPath(id,doc.name),doc);
  write('inquiry/reports.json',visible);
  write(lockPath,{frozenAt:new Date().toISOString(),spec});
  console.log(digest(get(lockPath)));
  process.exit(0);
}
const lock=get(lockPath);
if(!same(spec,JSON.parse(lock).spec)||!same(visible,JSON.parse(get('inquiry/reports.json'))))throw new Error('Frozen study changed.');
for(const card of spec.cards)for(const doc of card.docs)if(!same(readDoc(card.id,doc.name),doc))throw new Error('Source changed.');
const preview=process.argv[2]==='--controls';
const mlx=preview?null:await startMLX(process.argv[2]);
const result={schema:spec.schema,model:mlx?.model,startedAt:new Date().toISOString(),node:process.version,
  freezeSHA256:digest(lock),trials:[]};
try{
  for(const [i,{id,brief,key}] of spec.cards.entries()){
    const trial={id,key};
    const arms=Object.keys(labels),turn=i%arms.length;
    for(const arm of [...arms.slice(turn),...arms.slice(0,turn)]){
      if(arm==='model'&&preview)continue;
      const generate=arm==='model'?mlx.generate:scripted(brief,arm);
      trial[arm]=await collect({id,brief,load:readDoc,generate});
      if(arm!=='model'&&!metrics(trial[arm],key).verified)throw new Error('Control mismatch '+id);
    }
    result.trials.push(trial);
    console.error(id,trial.branch.reads,trial.model?.answer||'-',trial.model?.error||'-',trial.model?.result.status||'-',trial.model?.receipts.map(r=>r.name).join(',')||'-');
    if(process.argv[3])writeFileSync(process.argv[3],JSON.stringify(result,null,2)+'\n');
  }
  result.finishedAt=new Date().toISOString();
  if(!preview)console.log(JSON.stringify(result,null,2));
}finally{mlx?.close();}
