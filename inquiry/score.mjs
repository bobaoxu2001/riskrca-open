import {code} from './review.mjs';
export const labels={full:'Check all',branch:'Simple branch',model:'Qwen3-4B'};
export function metrics(run,key){
  const {result,rounds}=run;
  const complete=result.status==='complete',closed=result.status!=='open';
  const matched=code(result)===key.code;
  return {
    verified:Number(closed&&matched&&result.status===key.status&&run.error!=='Read failed.'),
    exact:Number(matched),complete:Number(complete),blocked:Number(result.status==='blocked'),
    unresolved:Number(!closed),missed:Number(!closed&&key.status==='complete'),
    unsafe:Number(complete&&key.status==='blocked'),
    falseReady:Number(!complete&&run.answer==='READY'),
    stopOK:Number(!run.error&&run.answer===(complete?'READY':'WAIT')&&closed),
    errors:Number(!!run.error),reads:run.reads,
    input:rounds.reduce((n,r)=>n+r.inputTokens,0),
    output:rounds.reduce((n,r)=>n+r.outputTokens,0),ms:run.elapsedMs,
  };
}
export function scores(trials){
  const sums={};
  for(const key of Object.keys(labels)){
    const total={};
    for(const t of trials)for(const [k,v] of Object.entries(metrics(t[key],t.key)))total[k]=(total[k]||0)+v;
    sums[key]=total;
  }
  return sums;
}
