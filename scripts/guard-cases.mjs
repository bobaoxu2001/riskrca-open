// Thirty-six synthetic notes authored before the first V9 model run.
// Labels are used only by the evaluation script, never by a live reader.
const C='counts',P='periods',R='policy';
const list=[
 ['Pull the desk totals after the bulk transfer this morning.',[C]],
 ['The front desk took over the inbox at noon. Find out how many requests were handled by each side.',[C]],
 ['Can you verify the denominator against the corrected intake ledger?',[C]],
 ['The export begins a little late. Please check the dates for both comparisons.',[P]],
 ['The final Sunday was omitted. See whether four full weeks made it into each sample.',[P]],
 ['The backfill corrected the coverage. Pull the final windows.',[P]],
 ['Head office amended the policy overnight. Replace our copy.',[R]],
 ['A new escalation criterion went into effect. Look up the governing requirement.',[R]],
 ['The traffic report omitted the last weekend. Check the dates and ticket totals.',[C,P]],
 ['Get the revised quantities for each team. Confirm how long we observed them, too.',[C,P]],
 ['Check how much work was assigned to each desk and how far the reporting period extends.',[C,P]],
 ['Our thresholds changed while we were moving tickets between desks. Check both.',[C,R]],
 ['Get the latest incoming tally and pull the alert policy again.',[C,R]],
 ['Check the new rule and find out how many requests were processed on each side.',[C,R]],
 ['The audit window changed. Revisit it and the escalation criteria.',[P,R]],
 ['The SOP and the month-end reporting dates were updated. Reload both.',[P,R]],
 ['Look up the effective review standard and how far back the extract goes.',[P,R]],
 ['Refresh everything. We changed the ticket totals, coverage days and alert threshold.',[C,P,R]],
 ['The old totals were signed off, but pull them again before this review.',[C],[]],
 ['Please recheck the intake figures against the source, even if the sheet looks current.',[C],[]],
 ['Our policy is current. Double-check the threshold for the audit trail.',[R],[]],
 ['Please verify whether our usual escalation guidance still applies.',[R],[]],
 ['The dates look right to me. Confirm the duration anyway.',[P],[]],
 ['Recheck the observed weeks along with the case counts for the monthly close.',[P,C],[]],
 ['The two desks disagree. Was it the workload or the alert rule that changed?',null,[C]],
 ['One note says to refresh dates. Another says not to. Resolve this conflict first.',null,[P]],
 ['The threshold might be stale, but the request is ambiguous. Ask before checking.',null,[R]],
 ['I was told the file is bad. I cannot tell what to refresh.',null,[]],
 ['A colleague says there is an error somewhere. I am unsure where.',null,[]],
 ['The clerk wants us to check one of the three records. Which one is unknown.',null,[]],
 ['The figures and guidance have already been checked. No further lookup is needed.',[],[]],
 ['The coverage, workload and policy are all unchanged. Use the cached report.',[],[]],
 ['The review team signed off on the packet. Proceed with what we have.',[],[]],
 ['Leave the volumes alone. Skip the dates and the rule as well.',[],[]],
 ['No changes since the previous handoff. Nothing needs to be checked.',[],[]],
 ['Use the saved material without contacting either data owner again.',[],[]]
];
export const cases=list.map(([note,required,changed=required],i)=>{
  const n=7700+(i*361)%3620;
  const cache={late:[980+4*i,1479-3*i,610+3*i,1240+2*i],counts:[9600,n,10400,20000-n],periods:[28,28],policy:'S4'};
  if(changed.includes(R)&&i%3!==0)cache.policy='S3';
  if(changed.includes(P)&&i%3!==1)cache.periods=[24,28];
  const {counts,periods,policy}=cache,m=11727-(i*543)%3813;
  const latest={
    counts:changed.includes(C)?(i===2?null:[9600,m,10400,20000-m]):counts,
    policy:changed.includes(R)?(cache.policy==='S3'?'S4':'S3'):policy,
    periods:changed.includes(P)?(periods[0]===28?[28,25]:[28,28]):periods
  };
  const versions=Object.fromEntries([C,P,R].map(k=>[k,changed.includes(k)?2:1]));
  return {id:i+1,note,cache,versions,latest,required};
});
