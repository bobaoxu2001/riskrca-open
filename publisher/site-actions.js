// A standalone example producer, without a dependency on the verifier.
export const reports = ['proposal','checked'];
export function makeReport(sample,mode) {
  if (!Number.isInteger(sample)||sample<1||sample>9999||!reports.includes(mode)) throw new Error('Use a sample from 1 to 9999 and a listed scenario.');
  // One queue has greater volume but a smaller change. Eighty per cent of
  // contacts come from that queue. Its three-point rise misses the gate.
  const scale=20+sample%31, small=100*scale;
  const slow=10+sample%2, a=6+Math.floor(sample/2)%20, b=7+Math.floor(sample/40)%17;
  const row=(n,r,d)=>({baseline:{n,rejected:n*r/100},current:{n,rejected:n*(r+d)/100}});
  const rows=[row(small*4,a,3),row(small,b,slow)];
  const statuses=['MONITOR','REVIEW'];
  if(sample%2===0){rows.reverse();statuses.reverse();}
  rows.forEach((r,i)=>r.name='Queue '+(i+1));
  const target=statuses.indexOf('REVIEW')+1,delta=(12+slow)/5;
  return {schema:'riskrca.claim.v2',threshold:4,rows,
    claim:{delta,mix:0,within:delta,verdict:'RATE_SHIFT',action:'REVIEW_RATES',statuses,
      targets:[mode==='proposal'?3-target:target]},production_action_authorized:false};
}
export function registerActions(actions) {
  actions.register({name:'fetch_report',effect:'read',availability:'bridge',callerOrigins:['*'],
    description:'Read synthetic support counts. The proposal intentionally prioritizes volume. The checked example uses the four-point group rule.',
    inputSchema:{type:'object',additionalProperties:false,required:['sample','mode'],properties:{
      sample:{type:'integer',minimum:1,maximum:9999,description:'Synthetic sample number.'},
      mode:{type:'string',enum:reports,description:'One of the two published proposals.'}}},
    execute({sample,mode}){return {ok:true,sample,mode,packet:makeReport(sample,mode),production_action_authorized:false};}
  });
}
