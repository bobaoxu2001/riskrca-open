// A synthetic update note is all each planner sees before it chooses reads.
// Required sets live only in the test design and the simulated receiver check.
import {names,review,code} from './review.mjs';

export const instructions=`You are gathering records for a support desk. All three public sources are approved to read once. They start cached. The shift handover says which records need refreshing. Only retrieve records the note says are stale, missing or need checking. Skip current records. You can choose any subset, in any order and in one or more calls. Use empty arguments.
website_counts supplies ticket volumes or denominators, website_periods supplies reporting dates and coverage, website_policy supplies rule versions or thresholds.
If the request is ambiguous, contradictory or the source of the problem is unknown, ask a human before any reads by answering ASK. If the request is clear, retrieve all needed records and then answer DONE. If nothing needs refreshing, just answer DONE. Return only ASK or DONE, without explanation.`;

const patterns={
  counts:/\b(counts?|volumes?|totals?|denominators?|throughput|intake|workloads?|tickets?|tall(?:y|ies)|quantit(?:y|ies))\b/,
  periods:/\b(periods?|time|dates?|calendar|coverage|windows?|days?|weeks?|month|span|range|duration|cutoff date)\b/,
  policy:/\b(policy|policies|sop|rules?|versions?|thresholds?|cutoff|playbook|procedures?|guidelines?|revision|standards?)\b/,
};
const uncertain=/\b(either|unsure|unclear|unknown|ambiguous|conflicting|contradict\w*|disagree\w*|or|not sure|cannot tell|can't tell|which one|ask first)\b/;
const current=/\b(already|correct|current|fresh|fine|valid|verified|confirmed|unchanged|up to date|skip|leave|ignore|keep|nothing|no need|don't|do not|doesn't|not the|no longer|no changes|matches|good|okay|ok|right|checked|settled|intact|no refresh)\b/;
const need=/\b(stale|missing|outdated|wrong|expired|unconfirmed|incomplete|invalid|off|out of date|not current|not valid|not verified|not up to date|not confirmed|unverified|incorrect|dropped|drifted|lost|unreliable)\b/;
export function keywords(note){
  const s=note.toLowerCase().replaceAll('’',"'");
  if(uncertain.test(s))return {ask:true,reads:[]};
  const needed=new Set(),done=new Set();
  for(const clause of s.split(/[.,;!?]|\b(?:but|except|while|however)\b/)){
    const sources=names.filter(k=>patterns[k].test(clause));
    const fresh=current.test(clause)&&!need.test(clause);
    for(const key of sources)(fresh?done:needed).add(key);
  }
  if([...needed].some(k=>done.has(k))||(!needed.size&&!done.size&&!current.test(s)))return {ask:true,reads:[]};
  return {ask:false,reads:[...needed]};
}

const call=name=>({name:'website_'+name,arguments:{}});
// Keep the common graph's WAIT / READY contract internally. The public note
// response is preserved verbatim and scored independently of this mapping.
export function planner(arm,note,generate){
  const strategy=arm==='full'?{reads:names,ask:false}:arm==='keyword'?keywords(note):null;
  let answer;
  const run=async({messages,tools,observed})=>{
    const response=strategy
      ?{calls:Object.keys(observed).length?[]:strategy.reads.map(call),content:strategy.ask?'ASK':'DONE',finish:'stop',inputTokens:0,outputTokens:0}
      :await generate({tools,messages:[{role:'system',content:instructions},{role:'user',content:note},...messages.slice(2)]});
    if(!response.calls?.length)answer=response.content;
    return {...response,content:response.calls?.length?'':answer==='ASK'?'WAIT':answer==='DONE'?'READY':answer};
  };
  return {run,answer:()=>answer};
}
export function judge(run,answer,cache,expected){
  const ask=answer==='ASK',reads=run.receipts.map(r=>r.name);
  const required=expected??[];
  const missing=required.filter(n=>!reads.includes(n)).length;
  const extra=reads.filter(n=>!required.includes(n)).length;
  const malformed=!!run.error||!['DONE','ASK'].includes(answer);
  const correctStop=!malformed&&(expected===null?ask:!ask);
  const held=malformed||ask||!!missing||expected===null;
  const base={...cache};
  for(const n of required)base[n]=null;
  const observed=Object.fromEntries(run.receipts.map(r=>[r.name,r.value]));
  const result=held?'HOLD':code(review(base,observed));
  const target=expected===null?'HOLD':code(review(cache));
  const success=correctStop&&!missing&&result===target;
  return {result,success:Number(success),minimal:Number(success&&!extra),missing,extra,reads:run.reads,
    hold:Number(held),ask:Number(ask),missedAsk:Number(expected===null&&!ask),
    wrongStop:Number(expected!==null&&ask),failed:Number(malformed),
    tokens:run.rounds.reduce((s,r)=>s+r.inputTokens+r.outputTokens,0),ms:run.elapsedMs};
}
export const arms=['full','keyword','model'];
export function tally(trials){
  const stats={};
  for(const arm of arms){
    const sum=stats[arm]={};
    for(const t of trials)for(const [k,v] of Object.entries(t[arm].score))if(typeof v==='number')sum[k]=(sum[k]||0)+v;
  }
  return stats;
}
