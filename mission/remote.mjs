import {investigateAssignment,parseDecision,decision,question} from './graph.mjs';
import {readReport,publishers} from '../exchange/peer.mjs';
import {auditReport,modes} from '../exchange/audit.mjs';

export const publisher=publishers.dispatch;
export const readRequest='Retrieve the approved public report using website_dispatch with no arguments as your first step. Only after reading it decide which specialists to ask, if any. A report you have not read is not evidence of a small sample.';
export const scenarios=[
  {sample:17,mode:'proposal',title:'Wrong queue'},
  {sample:18,mode:'checked',title:'Correct assignment'},
  {sample:529,mode:'sparse',title:'Too few tickets'},
  {sample:205,mode:'policy',title:'Different thresholds'},
  {sample:490,mode:'rerank',title:'Wrong order'},
  {sample:911,mode:'boundary',title:'Rounding trap'},
];
export function checkReport(report,selection){
  if(!report?.requestId || report.origin!==publisher || report.network!=='dispatch' ||
      report.tool!=='website_fetch_report' || report.sample!==selection.sample || report.mode!==selection.mode)
    throw new Error('Unmatched publisher receipt.');
  const audit=auditReport(report.packet);
  if(!audit.verification.valid||!audit.correction)throw new Error('No valid report.');
  return audit;
}

// The only way out of this graph is a one-shot argument-free read. The model
// cannot choose the publisher, case number, scenario, credentials or user data.
export async function remoteInvestigation({selection,consent,signal,generate,onStep}){
  const {sample,mode}=selection;
  if(!Number.isInteger(sample)||sample<1||sample>9999||!modes.includes(mode))throw new Error('Invalid report selection.');
  if(consent!==true)throw new DOMException('Read declined.','AbortError');
  let input;
  const result=await investigateAssignment({
    consent,signal,onStep,
    // A visitor explicitly requested one report. The model still emits every
    // choice itself. There is no forced prefix, injected call or automatic retry.
    generate:request=>{
      // Replace the stale no-counts task and its read pair with the validated
      // packet. All subsequent specialist choices and observations stay intact.
      const [system,initial,...history]=request.messages;
      const content=input?question(input):readRequest+' '+initial.content;
      return generate({...request,messages:[system,{role:'user',content},...(input?history.slice(2):history)]});
    },
    async readReport(active){
      const report=await readReport({sample,mode,signal:active,consent:true});
      checkReport(report,{sample,mode});
      input=report.packet;
      return report;
    }
  });
  return result;
}

export function checkRun(run,selection){
  if(!run.report)return {outcome:'NO_READ',accepted:false};
  const audited=checkReport(run.report,selection);
  const correct=decision(audited.correction.claim);
  const valid=!run.error&&!!parseDecision(run.answer);
  return {outcome:correct,accepted:valid&&run.answer===correct,publisherOK:audited.ok};
}

// Re-execute the recorded choices. No live model is implied. A fresh source
// receipt must match the recorded input before any recorded answer is shown.
export async function replay(run,selection,{live=false,consent=false,signal,onStep}={}){
  if(live&&consent!==true)throw new DOMException('Read declined.','AbortError');
  let index=0;
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const generate=async({tools})=>{
    const turn=run.rounds[index++];
    if(!same(turn?.available,tools.map(t=>t.function.name)))throw new Error('Graph changed.');
    return {...turn,content:turn.calls?.length?'':run.answer};
  };
  const playback=live
    ?await remoteInvestigation({selection,consent,signal,onStep,generate})
    :await investigateAssignment({consent:true,signal,onStep,generate,readReport:async()=>structuredClone(run.report)});
  const matched=index===run.rounds.length&&same(run.steps,playback.steps)&&same(run.report?.packet,playback.report?.packet)
    &&run.answer===playback.answer&&run.error===playback.error;
  if(!matched)throw new Error('The recorded choices no longer match current evidence.');
  if(live&&playback.report&&playback.report.requestId===run.report.requestId)throw new Error('A fresh receipt is required.');
  return playback;
}
