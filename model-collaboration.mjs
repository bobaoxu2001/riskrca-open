// Read-only tool availability for one explicit investigation. The provider
// generates every call and argument. Only the reference runner dispatches them.
import {isPublicQuery} from './protocol-actions.mjs';

const roles = new Map([
  ['risk_lead', 'website_inspect_case'],
  ['verifier', 'website_verify_evidence'],
  ['attribution', 'website_attribute_change'],
  ['strategist', 'website_review_strategy'],
]);

export function investigationQuestion(id, threshold) {
  if (!isPublicQuery({id,threshold})) throw new Error('Choose a public case.');
  return `Investigate case ${id} at ${threshold} pp. Use one function per message. Your first message must contain only website_inspect_case for this case and threshold. Wait for its result. In your next message delegate only to verifier. Wait for the coverage decision. Only if coverage is complete, delegate to attribution and wait for the breakdown. Finally ask strategist for a recommendation and wait. Tell each specialist to read its own website tool for ${id} at ${threshold} pp and return just the relevant fields in one short sentence. Never batch calls. Then give the verdict and human next step in two sentences. Distinguish group rate changes from weighted contributions.`;
}

export function collaboration({provider, trace, base, id, threshold, onStep = () => {}}) {
  const question = investigationQuestion(id,threshold);
  const steps = new Map();
  const display = id+' at '+threshold+' pp';
  const origin = base.replace(/\/$/,'');
  function nextRole(){
    if (!steps.has('risk_lead')) return 'risk_lead';
    if (!steps.has('verifier')) return 'verifier';
    if (steps.get('verifier').complete && !steps.has('attribution')) return 'attribution';
    if (!steps.has('strategist')) return 'strategist';
  }
  function record(agent, message) {
    const receipt=JSON.parse(message.content);
    const r=receipt.result;
    if (agent!==nextRole() || message.name!==roles.get(agent) ||
        receipt.action!==origin+'/riskrca#'+message.name.slice(8) ||
        receipt.status!=='succeeded' || !r?.ok || r.id!==id || r.threshold!==threshold ||
        r.production_action_authorized!==false || !receipt.requestId ||
        (agent==='verifier' && (typeof r.complete!=='boolean'||!r.verdict)) ||
        (agent==='attribution' && (!r.complete||!Number.isFinite(r.mix)||!Number.isFinite(r.within))) ||
        (agent==='strategist' && (r.verdict!==steps.get('verifier')?.verdict || !r.action))) {
      throw new Error('The public evidence did not match this investigation.');
    }
    steps.set(agent, r);
    onStep({agent,tool:message.name,result:structuredClone(r)});
  }
  return {
    question, steps,
    async chat(request) {
      const {parentSpan,messages,tools}=request;
      const agent=trace.spans.get(parentSpan)?.agent;
      if (!roles.has(agent)) throw new Error('Unknown role.');
      const last=messages.at(-1);
      if (last.role==='tool') {
        if (last.name===roles.get(agent)) record(agent,last);
        else if (agent!=='risk_lead' || !steps.has(last.name) || !JSON.parse(last.content).text) {
          throw new Error('A specialist did not return a finding.');
        }
      }
      const lead=agent==='risk_lead';
      const read=steps.get(agent);
      const next=lead ? nextRole() : read ? undefined : agent;
      const offered=next===agent ? roles.get(agent) : next;
      // The lead sees every read-only choice, including previously used ones.
      // The next permitted dispatch still depends on verified evidence.
      const available=next ? tools.filter(({function:fn})=>lead
        ? fn.name===roles.get(agent) || (roles.has(fn.name) && fn.name!==agent)
        : fn.name===offered) : [];
      if (next && !available.some(t=>t.function.name===offered)) throw new Error('The expected read or specialist is unavailable.');
      let task;
      if (next) {
        task='Current stage for '+display+'. Call one available function now, once. '+
          (next===agent ? 'Supply the case id and numeric threshold.' :
            'Delegate the current stage. Your request must include the case id, threshold in pp and task.')+
          ' Return only a tool call. Wait for its result.';
        if (lead && steps.get('verifier')?.complete===false) {
          task='The verifier returned incomplete coverage for '+display+'. Attribution is forbidden. Skip the breakdown. Delegate to '+offered+' for a human next step using the case id and threshold. Return only this one tool call.';
        }
      } else if (!lead) {
        task='Return one factual sentence under 30 words for '+display+'. Include the key finding and any limitation. No headings.';
      } else {
        const recommendation=steps.get('strategist');
        const facts={id,threshold,complete:recommendation.complete,verdict:recommendation.verdict,
          summary:recommendation.summary,action:recommendation.action};
        task='All available checks returned. Use the final tool facts below. State the exact verdict code and explain the finding in one sentence. Then give the recommended human next step. Do not calculate or add numbers. If coverage is incomplete, explicitly withhold attribution. Tool facts: '+JSON.stringify(facts);
      }
      const result=await provider.chat({...request,tools:available,messages:[...messages,{role:'user',content:task}]});
      const choices=result.toolCalls;
      if (!next) {
        if (choices.length || !result.content?.trim()) throw new Error('The model did not return a finding.');
      } else {
        if (choices.length!==1 || choices[0].function.name!==offered) throw new Error('The model did not select the next permitted step.');
        const args=JSON.parse(choices[0].function.arguments);
        if (next===agent ? args.id!==id || args.threshold!==threshold : !args.request?.trim()) {
          throw new Error('The model supplied incomplete or inconsistent arguments.');
        }
      }
      return result;
    },
  };
}
