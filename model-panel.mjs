// Opt-in, isolated from chat history, the guided demo and the current workspace.
import {TraceBus} from './runtime/trace.js';
import {runAgent, DeadlineClock} from './runtime/runner.js';
import {collaboration,investigationQuestion} from './model-collaboration.mjs';
import {isPublicQuery, publicIds} from './protocol-actions.mjs';
import {cases} from './evidence.mjs';
import {referenceFor} from './chat-evidence.mjs';

function configured(engine) {
  return engine.byokKey && engine.byokKey!=='demo' && engine.top.llm && !engine.top.llm.mock;
}

export async function runModelReview(engine, {id,threshold}, onStep, signal) {
  if (!isPublicQuery({id,threshold}) || !configured(engine)) throw new Error('Select a public example and a provider.');
  signal?.throwIfAborted();
  const {network,manifest,base,llm}=engine.top;
  const trace=new TraceBus();
  // Inherit the visitor-selected provider without changing its trace or copying credentials.
  const client=Object.create(llm);
  client.trace=trace;
  let calls=0;
  const provider={async chat(request) {
    if (++calls>11) throw new Error('Generation limit reached.');
    const reply=await client.chat(request);
    if (reply.finishReason==='length') throw new Error('The model reached its response limit.');
    return reply;
  }};
  const review=collaboration({provider,trace,base,id,threshold,onStep});
  const composition={remoteCalls:0,peerCalls:new Map(),maxRemoteCalls:0,maxCallsPerPeer:0,
    agentCalls:0,maxAgentCalls:24,deadline:Date.now()+90_000};
  const ctx={network,manifest,actions:engine.actions,trace,composition,baseOrigin:base,
    displayOrigin:new URL(base).host,isTop:true,frontMan:network.findFrontMan(),history:[],slyData:{},
    modelOverride:engine.modelOverride,llm:review,confirmWebsiteActions:async()=>false};
  composition.clock=new DeadlineClock(composition);
  const stop=()=>composition.clock.controller.abort();
  signal?.addEventListener('abort',stop,{once:true});
  try {
    const {text}=await runAgent(ctx,ctx.frontMan,review.question,null,[]);
    const decision=review.steps.get('strategist');
    if (!decision || !text?.trim()) throw new Error('Incomplete model review.');
    return {answer:text,decision,calls};
  } finally {
    signal?.removeEventListener('abort',stop);
    composition.clock.end();
  }
}

export function mountModelReview(engine,status) {
  const panel=document.createElement('details');
  panel.id='modelReview';
  panel.className='assistant-settings';
  // Static UI only. All provider output is inserted as literal text below.
  panel.innerHTML=`<summary>Run a staged investigation with your model</summary>
    <p>The lead chooses from four read-only options. Each specialist has one tool. The app checks the order and blocks attribution if coverage is incomplete. This separate run sends a public example and results to your provider, without chat history or custom inputs. Up to 11 requests may incur charges.</p>
    <form><label>Public example<select name="example"></select></label>
    <label>Threshold (pp)<input name="threshold" type="number" min="0" max="10" step="any" value="2" required></label>
    <button type="submit" class="primary">Run with my model</button>
    <button type="button" class="secondary" hidden>Stop</button></form>
    <details class="model-preview"><summary>See the initial question</summary><p></p></details>
    <div class="model-progress" role="status"></div>
    <ol></ol><p class="model-facts" hidden></p><p class="model-reply" hidden></p>`;
  const form=panel.querySelector('form');
  const {example,threshold}=form.elements;
  for (const c of cases) if (publicIds.includes(c.id)) example.add(new Option(c.title,c.id));
  const stop=form.querySelector('[type=button]');
  const progress=panel.querySelector('.model-progress');
  const reads=panel.querySelector('ol');
  const facts=panel.querySelector('.model-facts');
  const reply=panel.querySelector('.model-reply');
  function preview() {
    const id=example.value;
    const value=threshold.valueAsNumber;
    panel.querySelector('.model-preview p').textContent=isPublicQuery({id,threshold:value})
      ? investigationQuestion(id,value) : 'Choose a threshold from 0 to 10 pp.';
  }
  form.oninput=preview;
  preview();
  let active;
  stop.onclick=()=>active?.abort();
  form.onsubmit=async event=>{
    event.preventDefault();
    if (active) return;
    facts.hidden=reply.hidden=true;
    facts.textContent=reply.textContent='';
    reads.replaceChildren();
    const selected={id:example.value,threshold:threshold.valueAsNumber};
    if (!isPublicQuery(selected)) {
      progress.textContent='Choose a public example and a threshold from 0 to 10 pp.';
      return;
    }
    if (!configured(engine)) {
      progress.textContent='Choose a tool-capable provider in AI model settings below. No request sent.';
      return;
    }
    const label=selected.id+' at '+selected.threshold+' pp';
    active=new AbortController();
    for (const el of form.elements) el.disabled=el!==stop;
    stop.hidden=false;
    progress.textContent='Investigating '+label+'…';
    try {
      const {answer,decision,calls}=await runModelReview(engine,selected,({agent,tool,result})=>{
        const li=document.createElement('li');
        const details=document.createElement('details');
        const summary=document.createElement('summary');
        const receipt=document.createElement('pre');
        summary.textContent=agent+' · '+tool+(result.complete===false?' · Incomplete coverage. Attribution blocked.':'');
        receipt.textContent=JSON.stringify(result,null,2);
        details.append(summary,receipt);
        li.append(details);
        reads.append(li);
        progress.textContent=label+' · '+reads.children.length+' confirmed reads. Waiting for the model…';
      },active.signal);
      progress.textContent=label+' · '+reads.children.length+' confirmed reads · '+calls+' model requests';
      facts.textContent='Recomputed · '+decision.verdict+' · '+referenceFor(label);
      reply.textContent='Model answer (unverified) · '+answer;
      facts.hidden=reply.hidden=false;
    } catch {
      const outcome=active.signal.aborted?'Stopped.':'Review incomplete. Check the provider and its tool support.';
      progress.textContent=label+' · '+outcome+' '+reads.children.length+' confirmed reads. No final decision shown.';
    } finally {
      active=null;
      stop.hidden=true;
      for (const el of form.elements) el.disabled=false;
    }
  };
  status.after(panel);
}
