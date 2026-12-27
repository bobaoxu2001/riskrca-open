import {cards} from './cards.mjs';
import {facts,probe,rules,score} from './probe.mjs';

export const arms={plain:'Model only',rules:'Rules',checks:'Model + checks'};
export const names={website_windows:'Overall',website_groups:'Groups',website_contributions:'Contributions'};
export const sum=(a,f)=>a.reduce((t,x)=>t+f(x),0);
export function usage(run){
  const rounds=run.rounds??[];
  const input=sum(rounds,r=>r.inputTokens);
  const output=sum(rounds,r=>r.outputTokens);
  return {input,output,tokens:input+output,calls:rounds.length,reads:run.receipts?.length??0,ms:run.elapsedMs};
}
export function metrics(log) {
  if(log.trials.length!==cards.length || !cards.every((c,i)=>log.trials[i].id===c.id))throw new Error('Incomplete run.');
  const totals={};
  for (const arm of Object.keys(arms)) {
    const values=log.trials.map((trial,i)=>{
      const run=trial[arm];
      return {...usage(run),correct:!run.error&&score(run.answer,cards[i].expected)?1:0,failed:run.error?1:0};
    });
    totals[arm]=Object.fromEntries(Object.keys(values[0]).map(key=>[key,sum(values,v=>v[key])]));
  }
  return totals;
}

export function route(run) {
  return run.rounds.filter(r=>r.calls?.length).map(r=>r.calls.map(c=>names[c.name]??'Unknown').join(' + ')).join(' → ')||'No checks';
}

// Replay only recorded calls. All actual tool outputs are regenerated via the
// lab graph, validated and compared. No key, hosted model or network request.
export async function replay(card,trial) {
  if (trial.id!==card.id) throw new Error('Wrong trial.');
  let i=0;
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const live=await probe(card,true,async({tools})=>{
    const turn=trial.checks.rounds[i++];
    if(!same(turn.available,tools.map(s=>s.function.name)))throw new Error('Tool catalog changed.');
    return {...turn,content:turn.calls?.length?'':trial.checks.answer};
  });
  const matches=live.error===trial.checks.error && live.answer===trial.checks.answer &&
    i===trial.checks.rounds.length && same(live.receipts,trial.checks.receipts) && rules(facts(card))===trial.rules.answer;
  return {matches,receipts:live.receipts};
}
