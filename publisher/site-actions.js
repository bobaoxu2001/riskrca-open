// Standalone synthetic reports. No RiskRCA calculator or verifier is imported.
// The two original modes still use one target, a 4 pp threshold and V2 fields.
export const reports=Object.freeze(['proposal','checked','policy','insufficient','sparse',
  'none','multiple','rerank','masked','mix','boundary','mixed','quiet']);

export function makeReport(sample,mode) {
  if(!Number.isInteger(sample)||sample<1||sample>9999||!reports.includes(mode))
    throw new Error('Use a sample from 1 to 9999 and a listed scenario.');
  // Vary queue order independently of odd/even sample numbers. Sample 17 keeps
  // its original counts and order. This deterministic rotation is public.
  const seed=Math.abs((sample-17)*7919)%10007;
  const swap=seed>=5003, first=swap?2:1, second=3-first;
  const rates=(n,start,change,m=n)=>({
    baseline:{n,rejected:Math.round(n*start/100)},
    current:{n:m,rejected:Math.round(m*(start+change)/100)}
  });
  function packet(rows,delta,mix,verdict,action,statuses,targets,threshold=4){
    if(swap){rows.reverse();statuses.reverse();}
    rows.forEach((r,i)=>{r.name='Queue '+(i+1);});
    return {schema:'riskrca.claim.v2',threshold,rows,claim:{delta,mix,within:delta-mix,verdict,
      action,statuses,targets},production_action_authorized:false};
  }
  const n=(20+sample%31)*100, low=10+seed%8;
  const review=['REVIEW','REVIEW'],watch=['MONITOR','MONITOR'];
  switch(mode){
    case 'proposal':
    case 'checked':
    case 'policy':{
      const rise=11-Math.floor(seed/5)%2;
      const rows=[rates(4*n,6+Math.floor(sample/2)%20,3),rates(n,7+Math.floor(sample/40)%17,rise)];
      const shift=(12+rise)/5;
      // The volume-first proposal gets both fields wrong in the same direction.
      // Under a 3 pp policy both groups qualify and the larger contributes more.
      if(mode==='policy')return packet(rows,shift,0,'RATE_SHIFT','REVIEW_RATES',review,[first,second],3);
      const wrong=mode==='proposal';
      return packet(rows,shift,0,'RATE_SHIFT','REVIEW_RATES',
        wrong?['REVIEW','MONITOR']:['MONITOR','REVIEW'],[wrong?first:second]);
    }
    case 'insufficient':
    case 'sparse':{
      const rows=[rates(40,10+5*(seed%3),10),rates(40,10+5*(seed%4),10)];
      if(mode==='sparse')return packet(rows,10,0,'RATE_SHIFT','REVIEW_RATES',['REVIEW','MONITOR'],[first]);
      return packet(rows,10,0,'INSUFFICIENT','GATHER_DATA',['HOLD','HOLD'],[]);
    }
    case 'none':
      // The pooled increase clears its interval. Neither group clears its own.
      return packet([rates(500,15+seed%4,4),rates(500,17+seed%4,4)],
        4,0,'RATE_SHIFT','REVIEW_RATES',watch,[]);
    case 'multiple':
    case 'rerank':
      return packet([rates(4*n,low,4),rates(n,low+5,8)],4.8,0,'RATE_SHIFT','REVIEW_RATES',
        review,mode==='multiple'?[first,second]:[second,first]);
    case 'masked':
      return packet([rates(n,low,8),rates(n,low+12,-8)],0,0,'MONITOR','REVIEW_SEGMENTS',review,[1,2]);
    case 'mix':
      return packet([rates(4*n,low,-1,2*n),rates(n,low+20,-1,3*n)],7,8,'MIX_SHIFT','CHECK_MIX',watch,[]);
    case 'boundary':
      // 3.995 pp is below 4 even though a two-decimal display may suggest a tie.
      return packet([rates(10000,low,4),rates(10000,low+5,3.99)],
        3.995,0,'MONITOR','REVIEW_SEGMENTS',['REVIEW','MONITOR'],[first]);
    case 'mixed':
      return packet([rates(4*n,low,4,2*n),rates(n,low+10,4,3*n)],
        8,4,'MIXED_SHIFT','REVIEW_BOTH',review,[first,second]);
    case 'quiet':
      return packet([rates(n,low,2),rates(n,low+5,0)],1,0,'MONITOR','MONITOR',watch,[]);
  }
}

export function registerActions(actions) {
  actions.register({name:'fetch_report',effect:'read',availability:'bridge',callerOrigins:['*'],
    description:'Read one synthetic support report. The proposed queue decisions may be incorrect. No ticket moves.',
    inputSchema:{type:'object',additionalProperties:false,required:['sample','mode'],properties:{
      sample:{type:'integer',minimum:1,maximum:9999,description:'Synthetic sample number.'},
      mode:{type:'string',enum:[...reports],description:'Public scenario identifier.'}}},
    execute({sample,mode}){return {ok:true,sample,mode,packet:makeReport(sample,mode),production_action_authorized:false};}
  });
}
