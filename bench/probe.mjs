// Read-only research network. One model owns its stopping and dispatch decisions.
// No prompts, answers, graph tools, storage or credentials from the main site.
import {AgentNetwork,ActionRegistry,TraceBus,validateNetwork} from '../runtime/index.js';
import {runAgent} from '../runtime/runner.js';
import {investigate} from '../evidence.mjs';

export const labels={HOLD:'Resolve missing or sparse data',MONITOR:'Monitor only',GROUPS:'Review individual groups',MIX:'Check the mix',RATES:'Check rates inside groups',BOTH:'Review both factors'};
export const instructions=`You advise a human reviewer. No intervention is authorized.
Choose one decision code. Use exact arithmetic or available read-only functions as useful. You choose which checks to run, if any, in any order, separately or together. Each function takes no arguments and may be called once. You can stop any time.
Policy:
1. HOLD if coverage is not complete, either window has fewer than 100 cases or fewer than 10 events or non-events, or any group has under 30 cases in a window.
2. An overall alert requires absolute aggregate change at least the threshold AND a 95% independent-binomial difference interval excluding zero. If no overall alert, choose GROUPS if any group passes its own test, otherwise MONITOR. A group needs absolute change at least the threshold, a Bonferroni-adjusted interval excluding zero, and at least 100 cases with 10 events and 10 non-events in each window.
3. If overall alert, compare absolute contributions. Mix = sum of weight change times average group rate. Rates = sum of rate change times average group weight. Return MIX if mix dominates, RATES if rates dominate, BOTH if magnitudes are equal. This rule applies even if a group is flagged.
For the final answer return exactly one code, no explanation or formatting.`;

export function question({rows,threshold,coverage}){
  const lines=rows.map(({name,baseline:b,current:c})=>name+' '+b.rejected+'/'+b.n+' -> '+c.rejected+'/'+c.n);
  return 'Which review is appropriate? Coverage: '+coverage+'. Alert threshold: '+threshold+' percentage points.\nRejections/total, baseline -> current by group:\n'+lines.join('\n');
}
export function facts({rows,threshold,coverage}) {
  return investigate('custom',{rows,threshold,coverage});
}
export function rules(d) {
  return d.segmentReview.masked ? 'GROUPS' : ({
    INSUFFICIENT:'HOLD',MONITOR:'MONITOR',MIX_SHIFT:'MIX',RATE_SHIFT:'RATES',MIXED_SHIFT:'BOTH',
  })[d.verdict];
}
export const tools={
  windows:'Check coverage, minimum counts, aggregate change, threshold and overall 95% interval.',
  contributions:'Calculate symmetric mix and within-group contributions in percentage points.',
  groups:'Test individual groups against the threshold and adjusted confidence intervals.',
};
export function read(d,name) {
  const sufficient=d.checks[1].pass;
  if(name==='windows')return {coverage:d.coverage,sufficient,changePP:d.delta,thresholdPP:d.threshold,
    meetsThreshold:d.checks[3].pass,intervalExcludesZero:d.checks[2].pass,intervalPP:d.ci};
  if(!Object.hasOwn(tools,name))throw new Error('Unknown check.');
  if(!d.complete||!sufficient)return {withheld:true,coverage:d.coverage,sufficient};
  if(name==='contributions')return {mixPP:d.mix,withinGroupRatesPP:d.within};
  return {thresholdPP:d.threshold,groups:d.segmentReview.items.map(r=>({group:r.name,changePP:r.delta,
    sufficient:r.sufficient,adjustedFlag:r.flagged}))};
}
export function score(answer,expected) {
  return typeof answer==='string'&&Object.hasOwn(labels,answer.trim())&&answer.trim()===expected;
}

const operations=Object.keys(tools);
const names=operations.map(n=>'website_'+n);
const scope={base:'https://bench.invalid',network:'review_lab'};
const manifest={allowed_peers:[],actions:{version:1,agentTools:operations}};
export function setup(card) {
  const actions=new ActionRegistry();
  for (const name of operations) actions.register(scope,{
    name,effect:'read',description:tools[name],
    inputSchema:{type:'object',properties:{},additionalProperties:false},
    execute:()=>({ok:true,...read(facts(card),name),production_action_authorized:false}),
  });
  const network=new AgentNetwork({max_steps:4,llm_config:{model_name:'local/reviewer'},tools:[
    {name:'analyst',instructions,tools:names,function:{description:'Choose a review for fixed synthetic counts.'}},
    ...names.map(name=>({name,toolbox:name})),
  ]},scope.network);
  if(validateNetwork(network).errors.length || network.findFrontMan()!=='analyst')throw new Error('Invalid lab graph.');
  return {actions,network,trace:new TraceBus(),baseOrigin:scope.base,displayOrigin:'bench.invalid',isTop:true,
    frontMan:'analyst',history:[],slyData:{},manifest,confirmWebsiteActions:async()=>false};
}

// No forced prefix, repair, retry or hand-coded route. A call outside the
// remaining no-argument read capabilities terminates that condition.
export async function probe(card,withChecks,generate) {
  const ctx=setup(card),rounds=[],receipts=[],used=new Set(),seen=new Set();
  let serial=0,error,answer;
  const started=performance.now();
  ctx.llm={async chat({messages,tools:schemas}){
    for(const message of messages){
      if(message.role!=='tool'||seen.has(message.tool_call_id)) continue;
      seen.add(message.tool_call_id);
      const r=JSON.parse(message.content);
      if(r.status!=='succeeded'||!r.result?.ok||r.result.production_action_authorized!==false||
          r.action!==scope.base+'/'+scope.network+'#'+message.name.slice(8)) throw new Error('Invalid receipt.');
      receipts.push({tool:message.name,result:r.result});
    }
    const available=withChecks?schemas.filter(s=>!used.has(s.function.name)):[];
    const options=available.map(s=>s.function.name);
    const {calls,content,inputTokens,outputTokens,finish,error}=await generate({messages,tools:available});
    rounds.push({available:options,calls,inputTokens,outputTokens,finish});
    if(error||finish!=='stop')throw new Error('Invalid or truncated response.');
    for(const c of calls){
      if(!options.includes(c.name)||used.has(c.name)||Object.keys(c.arguments).length)throw new Error('Rejected tool call.');
      used.add(c.name);
    }
    return {content,toolCalls:calls.map(c=>({id:'decision-'+(++serial),type:'function',
      function:{name:c.name,arguments:JSON.stringify(c.arguments)}}))};
  }};
  try {
    answer=(await runAgent(ctx,ctx.frontMan,question(card),null,[])).text;
  } catch (e) {
    const known=['Invalid or truncated response.','Rejected tool call.','Invalid receipt.'];
    error=known.includes(e.message)?e.message:'Runtime failure.';
  }
  return {rounds,receipts,answer,error,elapsedMs:Math.round(performance.now()-started)};
}
