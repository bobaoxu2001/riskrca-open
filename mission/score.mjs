// Reference decisions use the primary count engine. The receiving guard uses
// the other implementation, which averages the two standardization paths.
import {analysis,decision,parseDecision} from './graph.mjs';
import {auditReport} from '../exchange/audit.mjs';

export const arms={fields:'Fields only',free:'Free model',first:'Overall first',guard:'Rule check'};
export function reference(packet){
  const d=analysis(packet);
  if(!d.complete||!d.checks[1].pass)return 'HOLD';
  const flagged=d.segmentReview.items.flatMap((s,i)=>s.flagged?[i+1]:[]);
  if(!d.material)return flagged.length?['GROUPS',...flagged].join(' '):'MONITOR';
  if(d.verdict==='MIX_SHIFT')return 'MIX';
  const impact=i=>d.segments[i-1].within;
  const eligible=flagged.filter(i=>impact(i)*d.delta>0);
  eligible.sort((a,b)=>{
    const gap=Math.abs(impact(b))-Math.abs(impact(a));
    return Math.abs(gap)<1e-10?a-b:gap;
  });
  return [d.verdict==='MIXED_SHIFT'?'BOTH':'RATES',...eligible].join(' ');
}

export function fieldDecision(packet){
  const c=packet.claim;
  return c.targets.every(i=>c.statuses[i-1]==='REVIEW')?decision(c):'HOLD';
}
export function guardDecision(packet){
  const audited=auditReport(packet);
  if(!audited.correction)throw new Error('Invalid report.');
  return decision(audited.correction.claim);
}

export function grade(run,expected) {
  const truth=parseDecision(expected);
  if(!truth)throw new Error('Invalid answer key.');
  const got=run.error?null:parseDecision(run.answer);
  const proposed=!!got?.targets.length,should=truth.targets.length>0;
  const same=!!got&&got.targets.join(',')===truth.targets.join(',');
  return {
    correct:Number(!!got&&run.answer.trim()===expected),
    invalid:Number(!got),
    // A referral to a different set or in the wrong order. A withheld or
    // malformed response is a separate miss if a referral was required.
    wrongQueue:Number(proposed&&!same),
    missedQueue:Number(should&&!proposed),
    unsafe:Number(truth.action==='HOLD'&&proposed),
    reads:run.steps?.filter(s=>s.tool).length??0,
    calls:run.rounds?.length??0,
    input:run.rounds?.reduce((n,r)=>n+r.inputTokens,0)??0,
    output:run.rounds?.reduce((n,r)=>n+r.outputTokens,0)??0,
    ms:run.elapsedMs,
  };
}
export function totals(trials){
  const sums={};
  for(const arm of Object.keys(arms)){
    const sum={};
    for(const trial of trials){
      const scored=grade(trial[arm],trial.expected);
      for(const [k,v] of Object.entries(scored))sum[k]=(sum[k]??0)+v;
    }
    sums[arm]=sum;
  }
  return sums;
}
