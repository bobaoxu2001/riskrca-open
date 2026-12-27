// No ID, labels or latest snapshot are inputs to the receiver. The transport
// validates each source revision and passes only its value to the planner.
import {names,review,code as actionCode,validateBrief} from '../inquiry/review.mjs';
import {outdated,arms} from './planning.mjs';

export function assess({cache,versions},run){
  validateBrief(cache);
  const stale=outdated(versions),observed={};
  for(const r of run.receipts){
    if(!names.includes(r.name)||Object.hasOwn(observed,r.name))throw new Error('Unexpected receipt.');
    observed[r.name]=r.value;
  }
  const missing=stale.filter(k=>!Object.hasOwn(observed,k));
  const base={...cache};
  for(const name of stale)base[name]=null;
  const checked=review(base,observed);
  const reason=run.error?'Planner or read failed.':run.answer==='ASK'?'Ask a human to clarify the handover.':
    run.answer!=='DONE'?'No valid completion.':missing.length?'Stale records remain: '+missing.join(', ')+'.':
    checked.status!=='complete'?'Missing, outdated or incomplete evidence.':
    checked.action==='HOLD'?'Insufficient sample.':'Evidence checked.';
  const result=run.error||run.answer!=='DONE'?
    {status:'blocked',action:'HOLD',targets:[],missing,blockers:[]} :checked;
  return {result,held:result.action==='HOLD',reason,missing,code:actionCode(result),observed};
}
// Offline scoring only. A pause caused by an error or a missed read is distinct
// from a justified hold. A clear request may ask to double-check a current source.
export function evaluate(card,run){
  const checked=assess(card,run);
  const ask=run.answer==='ASK',ambiguous=card.required===null;
  const required=card.required??[],got=run.receipts.map(r=>r.name);
  const omissions=required.filter(n=>!got.includes(n)).length;
  const extra=got.filter(n=>!required.includes(n)).length;
  const expected=ambiguous?'HOLD':actionCode(review({...card.cache,...card.latest}));
  const correct=checked.code===expected;
  const success=!run.error&&correct&&!omissions&&!checked.missing.length&&
    (ambiguous?ask&&!got.length:run.answer==='DONE');
  // Ambiguous cases need a question, even when no record was fetched.
  const resolved=ambiguous?ask&&!got.length&&!run.error:success;
  return {
    success:Number(resolved),minimal:Number(resolved&&!extra),correct:Number(correct),
    wrongRelease:Number(!checked.held&&!correct),staleHeld:Number(checked.missing.length>0),
    unnecessaryHold:Number(checked.held&&expected!=='HOLD'),ask:Number(ask),
    missedAsk:Number(ambiguous&&!ask),extraAsk:Number(!ambiguous&&ask),omissions,extra,
    failed:Number(!!run.error),reads:run.reads,inference:Number(run.route==='model'),
    tokens:run.rounds.reduce((s,t)=>s+(t.inputTokens??0)+(t.outputTokens??0),0),ms:run.elapsedMs
  };
}
export function summarize(cases,trials){
  return Object.fromEntries(arms.map(arm=>{
    const sum={};
    for(const t of trials){
      const score=evaluate(cases.find(c=>c.id===t.id),t[arm]);
      for(const [key,n] of Object.entries(score))sum[key]=(sum[key]||0)+n;
    }
    return [arm,sum];
  }));
}
