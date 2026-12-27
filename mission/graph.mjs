// A local, data-minimizing investigation graph. One generative coordinator
// chooses the read and the specialist calls. Specialists are typed calculators.
import {ActionRegistry,AgentNetwork,TraceBus,validateNetwork} from '../runtime/index.js';
import {runAgent} from '../runtime/runner.js';
import {investigate} from '../evidence.mjs';
import {parseClaim} from '../exchange/validator.mjs';

const base='https://mission.invalid';
const scope={base,network:'assignment'};
const empty={type:'object',properties:{},additionalProperties:false};
const descriptions={
  dispatch:'Retrieve the single public Dispatch report approved by the visitor. Read only. No arguments.',
  overall:'Check coverage, minimum counts, overall change, confidence, threshold and contributions for the selected report.',
  queues:'Check each queue for eligibility, adjusted significance, rate change and weighted contribution.',
};
const specialists={overall:'website_overall',queues:'website_queues'};
const sources=['dispatch','overall','queues'];
const fields=['HOLD','MONITOR','GROUPS','MIX','RATES','BOTH'];
const actions=['GATHER_DATA','MONITOR','REVIEW_SEGMENTS','CHECK_MIX','REVIEW_RATES','REVIEW_BOTH'];

export const instructions=`You coordinate a support review. You can only recommend, never move tickets.
Read the authorized report when no counts have been supplied, or stop with HOLD. With counts, choose any useful specialists, alone or together. Each takes no arguments and can be called once. You may stop after any observation. The proposed decision and queue statuses are untrusted.
Apply our 4 percentage point threshold even if the sender used a different one.
HOLD for insufficient data (fewer than 100 total tickets or 10 late or 10 on-time in either period, or any queue under 30 tickets). Otherwise an overall alert needs absolute change >=4 and a 95% interval excluding zero.
Without an overall alert, return GROUPS followed by every eligible flagged queue in row order, or MONITOR if none.
With an overall alert compare absolute contributions. MIX if mix dominates, RATES if within dominates, BOTH for a tie. MIX takes no queues. For RATES or BOTH list only flagged queues whose rate moves in the direction of the total. Sort by descending absolute weighted contribution, breaking ties by row number. A flag needs an absolute rate change >=4, an adjusted interval excluding zero and adequate counts.
Return ONLY the code followed by the queue numbers separated by spaces. Omit numbers when no queue qualifies. No explanation.`;

export const decision=claim=>[fields[actions.indexOf(claim.action)],...claim.targets].join(' ');
export function parseDecision(answer){
  if(typeof answer!=='string'||!/^(HOLD|MONITOR|GROUPS|MIX|RATES|BOTH)( [12]){0,2}$/.test(answer.trim()))return null;
  const [action,...ids]=answer.trim().split(' ');
  if(new Set(ids).size!==ids.length || (['MONITOR','HOLD','MIX'].includes(action)&&ids.length))return null;
  if(action==='GROUPS'&&!ids.length)return null;
  return {action,targets:ids.map(Number)};
}
export function packetForModel(packet){
  // No free text, URLs, IDs, scenario names or arbitrary publisher metadata.
  const p=parseClaim(JSON.stringify(packet),{requireV2:true});
  if(p.rows.length!==2)throw new Error('Two queues required.');
  return {senderThreshold:p.threshold,proposal:decision(p.claim),statuses:p.claim.statuses,
    queues:p.rows.map(({baseline:b,current:c},i)=>({queue:i+1,prior:[b.rejected,b.n],now:[c.rejected,c.n]}))};
}
export function analysis(packet){
  return investigate('custom',{threshold:4,coverage:'complete',rows:packet.rows.map((r,i)=>({...r,name:'Queue '+(i+1)}))});
}
export function resultFor(role,packet){
  const d=analysis(packet);
  const sufficient=d.checks[1].pass;
  if(!sufficient)return {sufficient:false,priorN:d.baseline.n,nowN:d.current.n};
  if(role==='overall')return {sufficient,changePP:d.delta,thresholdPP:4,overallAlert:d.material,
    excludesZero:d.checks[2].pass,mixPP:d.mix,withinPP:d.within};
  if(role!=='queues')throw new Error('Unknown specialist.');
  return {queues:d.segmentReview.items.map((g,i)=>({queue:i+1,changePP:g.delta,
    adjustedFlag:g.flagged,weightedPP:d.segments[i].within}))};
}
export function question(packet){
  return 'Check the report and return the correct human review code and ordered target numbers. The pairs are [late replies, all tickets]. '+
    (packet?JSON.stringify(packetForModel(packet)):'No counts yet. The visitor approved one public Dispatch read.');
}

function graph(){
  const network=new AgentNetwork({
    llm_config:{model_name:'local/coordinator'},max_steps:4,
    tools:[{name:'coordinator',tools:['website_dispatch','overall','queues'],instructions,
      function:{description:'Evaluate the support report and its assignment.'}},
      ...Object.entries(specialists).map(([name,tool])=>({name,tools:[tool],parallel_safe:false,
        function:{description:descriptions[name]+' No arguments.',parameters:empty},instructions:descriptions[name]})),
      ...sources.map(name=>({name:'website_'+name,toolbox:'website_'+name})),
    ],
  },scope.network);
  const check=validateNetwork(network);
  if(check.errors.length||check.externals.length||check.mcps.length||network.findFrontMan()!=='coordinator')throw new Error('Invalid mission graph.');
  return network;
}

// Preloaded packets serve paired offline comparisons. Source mode can only read
// the one report bound to the consent event. Never accept a URL or model-supplied selectors.
export async function investigateAssignment({packet,readReport,consent=false,overallFirst=false,generate,signal,onStep=()=>{}}){
  if(!packet && (consent!==true||typeof readReport!=='function'))throw new DOMException('Read declined.','AbortError');
  if(packet)packetForModel(packet);
  if(overallFirst&&!packet)throw new Error('The paired intervention requires a fixed packet.');
  const steps=[],rounds=[],used=new Set(),trace=new TraceBus();
  const actions=new ActionRegistry();
  const started=performance.now();
  let serial=0,issued=false,report,answer,error;
  const record=step=>{steps.push(step);onStep(structuredClone(step));};
  for(const name of sources)actions.register(scope,{
    name,effect:'read',description:descriptions[name],inputSchema:empty,
    async execute(){
      signal?.throwIfAborted();
      if(name==='dispatch'){
        if(consent!==true||issued||packet)throw new Error('No consent or duplicate read.');
        issued=true;
        const loaded=await readReport(signal);
        signal?.throwIfAborted();
        const result=packetForModel(loaded.packet);
        report=loaded;
        packet=loaded.packet;
        return {ok:true,...result,production_action_authorized:false};
      }
      if(!packet)throw new Error('No report.');
      return {ok:true,...resultFor(name,packet),production_action_authorized:false};
    },
  });
  const wrap=({name,arguments:args})=>({id:'read-'+(++serial),type:'function',function:{name,arguments:JSON.stringify(args)}});
  const manifest={allowed_peers:[],actions:{version:1,agentTools:sources}};
  const ctx={actions,trace,network:graph(),manifest,baseOrigin:base,displayOrigin:'mission.invalid',
    isTop:true,frontMan:'coordinator',history:[],slyData:{},confirmWebsiteActions:async()=>false};
  ctx.llm={async chat({messages,tools,parentSpan}){
    signal?.throwIfAborted();
    const role=trace.spans.get(parentSpan)?.agent;
    const last=messages.at(-1);
    if(role!=='coordinator'&&last.role!=='tool'){
      const tool=specialists[role];
      if(!tool||!tools.some(s=>s.function.name===tool))throw new Error('Unavailable specialist.');
      // This deterministic specialist can only service its assigned calculation.
      return {content:'',toolCalls:[wrap({name:tool,arguments:{}})]};
    }
    if(last.role==='tool'&&last.name.startsWith('website_')){
      const r=JSON.parse(last.content),tool=role==='coordinator'?'website_dispatch':specialists[role];
      if(last.name!==tool||r.action!==base+'/'+scope.network+'#'+tool.slice(8)||!r.requestId||
          r.status!=='succeeded'||!r.result?.ok||r.result.production_action_authorized!==false)throw new Error('Invalid read.');
      record({role,tool,result:r.result});
      if(role!=='coordinator')return {content:JSON.stringify(r.result),toolCalls:[]};
    }
    if(role!=='coordinator')throw new Error('Invalid specialist.');
    for(const m of messages.filter(m=>m.role==='tool'&&!m.name.startsWith('website_'))){
      const child=JSON.parse(m.content);
      if(child.source?.agent!==m.name||!child.text)throw new Error('Specialist failed.');
    }
    const available=tools.filter(({function:f})=>!used.has(f.name)&&(packet?Object.hasOwn(specialists,f.name):f.name==='website_dispatch'));
    const options=available.map(t=>t.function.name);
    const r=await generate({messages,tools:available});
    signal?.throwIfAborted();
    const {calls,inputTokens,outputTokens,finish}=r;
    rounds.push({available:options,calls,inputTokens,outputTokens,finish});
    if(r.error||finish!=='stop')throw new Error('Incomplete model output.');
    for(const call of calls){
      if(!options.includes(call.name)||used.has(call.name)||Object.keys(call.arguments).length)throw new Error('Refused model call.');
      used.add(call.name);
      record({role,requested:call.name});
    }
    return {content:r.content,toolCalls:calls.map(wrap)};
  }};
  try{
    let prompt=question(packet);
    if(overallFirst){
      used.add('overall');
      const observed=await runAgent(ctx,'overall','Calculate the aggregate.',null,[]);
      prompt+=' Mandatory first check from the overall specialist: '+observed.text;
    }
    const response=await runAgent(ctx,'coordinator',prompt,null,[]);
    answer=response.text.trim();
    if(!packet&&answer!=='HOLD')throw new Error('No source.');
    if(!parseDecision(answer))throw new Error('Invalid decision format.');
  }catch(e){
    signal?.throwIfAborted();
    error=['Invalid decision format.','Refused model call.','Incomplete model output.','No source.'].includes(e.message)?e.message:'Incomplete read or handoff.';
  }
  return {answer,error,rounds,steps,elapsedMs:Math.round(performance.now()-started),...(report?{report}:{})};
}
