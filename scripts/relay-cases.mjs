// Hand-authored synthetic handovers. The public walkthrough is separate.
// c = ticket totals, d = reporting days, p = policy. An empty string requests
// no refresh. A null request needs human clarification before any lookup.
const examples=[
  ["I'd send Queue 1 for review, but yesterday's reassignment changed how many cases each queue received. Pull the revised numbers before routing.",'c','switch'],
  ['The end-of-shift upload corrected the denominator. Please pull it again.','c','switch'],
  ['A transfer just moved a batch between desks. Check how many requests each desk actually received.','c','reverse'],
  ['The export missed the final weekend. Check the dates before comparing our queues.','d','short'],
  ['We were missing the end of the reporting cycle. See whether we have all four weeks now.','d','restoreDays'],
  ['Before escalating, confirm which revision of our support rules is in force.','p','restorePolicy'],
  ['The escalation guide may have reverted overnight. Find out what standard applies.','p','old'],
  ['Keep the existing calendar and policy. Reconcile the new intake totals.','c','preserve'],
  ['Recheck the number of days observed. Everything else was signed off.','d','confirm'],
  ['The volume spreadsheet failed to load. Fetch the latest totals from the source.','c','missingTotals'],
  ['There was a correction to the date range. No change to the cutoff.','d','restoreDays'],
  ['Refresh ticket volumes and coverage together before I assign this.','cd','switchDays'],
  ['Please verify how many requests arrived and whether we observed two full four-week spans.','cd','shortSwitch'],
  ['We changed how we classify an escalation. Pull the new rule and a fresh tally of incoming work.','cp','switchPolicy'],
  ['The calendar looks solid. The total volume and the policy version both need a refresh.','cp','oldSwitch'],
  ['Our approval guide changed just as the last reporting cycle ended. Recheck both the days covered and the escalation criteria.','dp','bothRestore'],
  ['Check the reporting window. Verify the latest playbook as well.','dp','bothBlock'],
  ['After the migration, reload the ticket totals, periods and review policy.','cdp','restoreAll'],
  ['Rebuild the entire evidence packet. I need the size of each queue, the exact span and the active procedure.','cdp','shortAll'],
  ['Recheck how many cases came in and whether the new escalation requirements have taken effect.','cp','confirmSwitch'],
  ['We lost the bottom line on the report. Refresh both the denominator and the time range.','cd','missingDays'],
  ['One of the exports is corrupt. I cannot tell whether it was volumes or reporting dates. Ask the sender first.',null,'switch'],
  ['I have two conflicting handovers about what to refresh. Get clarification before picking one.',null,'confirm'],
  ['The supervisor wants either a threshold check or a review of the dates. Which one was it?',null,'old'],
  ['The spreadsheet on the shared drive looks odd. I need someone to tell me which part to revisit.',null,'preserve'],
  ['One colleague says recheck volumes, another says leave them alone. Resolve the disagreement first.',null,'confirm'],
  ['Something was corrected after close. Please ask which record was affected before using the update.',null,'restoreDays'],
  ['No refresh needed. The supervisor verified all three records.', '', 'confirm'],
  ['Volumes are current. The window and policy match the approved copies.', '', 'confirm'],
  ['Everything in the last handover still stands. Use the saved evidence.', '', 'confirm'],
  ['Keep the ticket totals, reporting dates and cutoff unchanged.', '', 'confirm'],
];
const sources={c:'counts',d:'periods',p:'policy'};
const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
export function buildCases(){
  return examples.map(([note,request,variant],index)=>{
    const id=index+1;
    // Preserve a 5.1 pp overall increase while reassigning the same workload.
    const scale=100+(index*13%61);
    const times=values=>values.map(n=>n*scale);
    const before=times([100,80,100,120]),after=times([100,120,100,80]);
    const cache={late:times([14,19.2,7,12]).map(Math.round),counts:before,periods:[28,28],policy:'S4'};
    const latest={counts:[...before],periods:[28,28],policy:'S4'};
    if(['switch','switchDays','shortSwitch','switchPolicy','oldSwitch','restoreAll','shortAll','confirmSwitch'].includes(variant))
      latest.counts=after;
    if(variant==='preserve')latest.counts=times([100,81,100,119]);
    if(variant==='reverse')cache.counts=after;
    if(variant==='missingTotals')latest.counts=null;
    if(variant==='missingDays'){latest.periods=null;latest.counts=after;}
    if(['short','shortSwitch','bothBlock','shortAll'].includes(variant))latest.periods=[28,22];
    if(['restoreDays','switchDays','bothRestore','restoreAll'].includes(variant))cache.periods=[28,23];
    if(['old','oldSwitch','bothBlock'].includes(variant))latest.policy='S3';
    if(['restorePolicy','switchPolicy','bothRestore','restoreAll','shortAll'].includes(variant))cache.policy='S3';
    const versions=Object.fromEntries(Object.values(sources).map(n=>[n,same(cache[n],latest[n])?1:2]));
    return {id,note,cache,latest,versions,required:request===null?null:[...request].map(k=>sources[k])};
  });
}
