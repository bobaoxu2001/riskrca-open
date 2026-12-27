// Portable, dependency-free verification of two-period count claims.
// No imports, model, storage, I/O or knowledge of the publisher's examples.
export const LIMIT = 32 * 1024;
export const SCHEMA = 'riskrca.claim.v2';
export const LEGACY_SCHEMA = 'riskrca.claim.v1';
const codes = {
  MIX_SHIFT:'CHECK_MIX', RATE_SHIFT:'REVIEW_RATES', MIXED_SHIFT:'REVIEW_BOTH',
  MONITOR:'MONITOR', INSUFFICIENT:'GATHER_DATA',
};
const zBySize = [null, null, 2.2414027276049464, 2.3939797998185104, 2.4977054744123737,
  2.5758293035489, 2.638257273476751, 2.690109527158866, 2.734368786533176];
const near = (x,y) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x-y) < 1e-9;
const round = x => Math.round(x*1e12)/1e12 || 0;
const terms = ['baseline','current'];
const sum = (rows,fn) => rows.reduce((s,r)=>s+fn(r),0);
const rate = w => 100*w.rejected/w.n;
const margin = w => Math.min(w.rejected,w.n-w.rejected);
const enough = w => w.n>=100 && margin(w)>=10;
const supported = ci => ci[0]>0 || ci[1]<0;
const validThreshold = t => Number.isFinite(t) && t>=0 && t<=10;

function shape(o,keys){
  if (!o || typeof o!=='object' || Array.isArray(o)) return false;
  const list=keys.split(' ');
  return Object.keys(o).length===list.length && list.every(k=>Object.hasOwn(o,k));
}

function rowError(rows){
  if (!Array.isArray(rows) || rows.length<2 || rows.length>8) return 'Supply two to eight groups.';
  const seen=new Set();
  for (const row of rows) {
    if (!shape(row,'name baseline current') || typeof row.name!=='string' || row.name!==row.name.trim() ||
        !/^[\p{L}\p{M}\p{N} .()_&'/-]{1,48}$/u.test(row.name) || !/[\p{L}\p{N}]/u.test(row.name))
      return 'Each row needs a short group name and exactly two windows.';
    const key=row.name.normalize('NFKC').toLowerCase();
    if (seen.has(key)) return 'Group labels must be unique.';
    seen.add(key);
    for (const k of terms) {
      const w=row[k];
      if (!shape(w,'n rejected') || !Number.isInteger(w.n) || w.n<1 || w.n>1e9 ||
          !Number.isInteger(w.rejected) || w.rejected<0 || w.rejected>w.n)
        return 'Use integer totals from 1 through 1 billion and event counts from zero through the total.';
    }
  }
  return null;
}

function validate(packet,requireV2=false){
  if (!shape(packet,'schema threshold rows claim production_action_authorized') ||
      ![SCHEMA,LEGACY_SCHEMA].includes(packet.schema) || packet.production_action_authorized!==false)
    return 'Use a recognized RiskRCA claim with no extra fields and production authority set to false.';
  const v2=packet.schema===SCHEMA;
  if(requireV2&&!v2) return 'A V2 claim is required to check group assignments. V1 has no group decisions.';
  if (!validThreshold(packet.threshold)) return 'The alert threshold must be between 0 and 10 percentage points.';
  const problem=rowError(packet.rows);
  if(problem) return problem;
  const c=packet.claim;
  if(v2){
    if(!shape(c,'delta mix within verdict action targets statuses'))
      return 'V2 requires the total, mix, within-group change, verdict, action, targets and statuses.';
    const n=packet.rows.length;
    if(!Array.isArray(c.targets)||c.targets.length>n||new Set(c.targets).size!==c.targets.length||
        !Array.from(c.targets).every(t=>Number.isInteger(t)&&t>=1&&t<=n))
      return 'Targets must be distinct row numbers starting at 1.';
    if(!Array.isArray(c.statuses)||c.statuses.length!==n||
        !Array.from(c.statuses).every(s=>['HOLD','MONITOR','REVIEW'].includes(s)))
      return 'Provide one HOLD, MONITOR or REVIEW status per row.';
  }else if (!shape(c,'delta mix within verdict') && !shape(c,'delta mix within verdict action'))
    return 'V1 allows the total, mix, within-group change, verdict and optional action only.';
  // Adding up to eight contributions rounded to 12 places can put the
  // result a few trillionths of a point beyond the physical endpoint.
  if (!Number.isFinite(c.delta) || Math.abs(c.delta)>100 ||
      ![c.mix,c.within].every(x=>Number.isFinite(x)&&Math.abs(x)<=100+1e-11) ||
      typeof c.verdict!=='string' || !Object.hasOwn(codes,c.verdict) ||
      (Object.hasOwn(c,'action') && ![...Object.values(codes),'REVIEW_SEGMENTS'].includes(c.action)))
    return 'Use finite percentage points between −100 and 100 and supported verdict and action codes.';
  return null;
}

// Reject ambiguous duplicate names including escaped keys. JSON.parse first
// establishes valid syntax so only string tokens and object scopes matter.
export function parseClaim(text,{requireV2=false}={}){
  if (typeof text!=='string' || text.length>LIMIT || new TextEncoder().encode(text).length>LIMIT)
    throw new RangeError('Choose one UTF-8 JSON file up to 32 KiB.');
  const raw=text.replace(/^\ufeff/,'');
  let packet;
  try { packet=JSON.parse(raw); }
  catch { throw new TypeError('The file is not valid JSON. Check the sample format.'); }
  const scopes=[];
  for (const [token] of raw.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}]/g)) {
    if (token==='{') scopes.push(new Set());
    else if (token==='}') scopes.pop();
    else if (token.endsWith(':')) {
      const name=JSON.parse(token.slice(0,-1));
      if (scopes.at(-1).has(name)) throw new TypeError('Remove duplicate JSON fields.');
      scopes.at(-1).add(name);
    }
  }
  const error=validate(packet,requireV2);
  if (error) throw new TypeError(error);
  return packet;
}

// Count-space variances for ordinary margins. Sparse margins get a
// Newcombe difference interval assembled from two Wilson score limits.
function interval(b,c,z=1.959963984540054){
  const delta=rate(c)-rate(b);
  if (Math.min(margin(b),margin(c))>=10){
    const variance=w=>1e4*w.rejected*(w.n-w.rejected)/(w.n**3);
    const radius=z*Math.sqrt(variance(b)+variance(c));
    return [delta-radius,delta+radius];
  }
  function limit({n,rejected:k}, sign){
    const center=k+z*z/2, radius=z*Math.sqrt(k*(n-k)/n+z*z/4);
    return 100*(center+sign*radius)/(n+z*z);
  }
  return [delta-Math.hypot(rate(c)-limit(c,-1),limit(b,1)-rate(b)),
    delta+Math.hypot(limit(c,1)-rate(c),rate(b)-limit(b,-1))];
}

// Change the two factors in both orders and average their increments.
// Independently compute every segment from its own four joint rates.
export function rebuild(rows,threshold){
  const error=rowError(rows);
  if (error || !validThreshold(threshold)) throw new TypeError(error || 'Invalid threshold.');
  const [b,c]=terms.map(k=>({n:sum(rows,r=>r[k].n),rejected:sum(rows,r=>r[k].rejected)}));
  const segments=rows.map(({name,baseline:p,current:q})=>{
    const left=p.n/b.n, right=q.n/c.n;
    const start=left*rate(p), end=right*rate(q);
    const ratesFirst=left*rate(q), mixFirst=right*rate(p);
    const within=round(((ratesFirst-start)+(end-mixFirst))/2);
    const mix=round(((mixFirst-start)+(end-ratesFirst))/2);
    return {name, baseline:{...p,rate:rate(p),weight:100*left},current:{...q,rate:rate(q),weight:100*right},
      delta:round(rate(q)-rate(p)),mix,within};
  });
  const atOldWeights=sum(segments,s=>s.baseline.weight*s.current.rate/100);
  const atOldRates=sum(segments,s=>s.current.weight*s.baseline.rate/100);
  const mix=round(((atOldRates-rate(b))+(rate(c)-atOldWeights))/2);
  const within=round(((atOldWeights-rate(b))+(rate(c)-atOldRates))/2);
  const delta=round(rate(c)-rate(b));
  const ci=interval(b,c);
  const sufficient=enough(b)&&enough(c)&&rows.every(r=>r.baseline.n>=30&&r.current.n>=30);
  const reconciled=near(mix+within,delta)&&near(sum(segments,s=>s.mix),mix)&&near(sum(segments,s=>s.within),within);
  if(!reconciled) throw new Error('The independent calculation did not reconcile.');
  const material=sufficient && supported(ci) && Math.abs(delta)>=threshold;
  const gap=Math.abs(mix)-Math.abs(within);
  const verdict=!sufficient?'INSUFFICIENT':!material?'MONITOR':Math.abs(gap)<=1e-10?'MIXED_SHIFT':
    gap>0?'MIX_SHIFT':'RATE_SHIFT';
  const screen=segments.map(({name,baseline,current,delta})=>{
    const band=interval(baseline,current,zBySize[rows.length]);
    const eligible=enough(baseline)&&enough(current);
    return {name,delta,ci:band,sufficient:eligible,
      flagged:sufficient&&eligible&&supported(band)&&Math.abs(delta)>=threshold};
  });
  const masked=!material && screen.some(s=>s.flagged);
  const action=masked?'REVIEW_SEGMENTS':codes[verdict];
  // Row numbers survive anonymization. Rank supported, same-direction rate
  // contributions. A masked alert instead sends every flag for separate review.
  const statuses=screen.map(g=>!sufficient||!g.sufficient?'HOLD':g.flagged?'REVIEW':'MONITOR');
  const alerts=screen.flatMap((g,i)=>g.flagged?[i+1]:[]);
  const impact=i=>segments[i-1].within;
  const targets=masked?alerts:['REVIEW_RATES','REVIEW_BOTH'].includes(action)
    ? alerts.filter(i=>impact(i)*delta>0).sort((i,j)=>{
        const gap=Math.abs(impact(j))-Math.abs(impact(i));
        return Math.abs(gap)<=1e-10?i-j:gap;
      })
    : [];
  return {baseline:rate(b), current:rate(c),delta,mix,within,atOldWeights:round(atOldWeights),
    atOldRates:round(atOldRates),ci,segments,sufficient,material,verdict,screen,masked,
    action,targets,statuses};
}

function invalid(message,version=null){
  return {valid:false,ok:false,version,source:'unverified',balanced:false,arithmeticOK:false,decisionOK:false,assignmentOK:null,
    checks:[],computed:null,correction:null,error:message,production_action_authorized:false};
}

/** Assess a complete, classified two-window packet. Input provenance is never established. */
export function verifyClaim(packet,options={}){
  try{
    const version=packet?.schema===SCHEMA?2:packet?.schema===LEGACY_SCHEMA?1:null;
    const problem=validate(packet,options.requireV2);
    if(problem) return invalid(problem,version);
    const c=packet.claim, d=rebuild(packet.rows,packet.threshold);
    const balanced=near(c.mix+c.within,c.delta);
    const checks=[
      {id:'delta',label:'Total change',pass:near(c.delta,d.delta)},
      {id:'balance',label:'Contributions add up',pass:balanced},
      {id:'mix',label:'Group mix',pass:near(c.mix,d.mix)},
      {id:'within',label:'Within groups',pass:near(c.within,d.within)},
      {id:'verdict',label:'Verdict',pass:c.verdict===d.verdict},
    ];
    const correction={delta:d.delta,mix:d.mix,within:d.within,verdict:d.verdict};
    if(Object.hasOwn(c,'action')){
      checks.push({id:'action',label:'Review action',pass:c.action===d.action});
      correction.action=d.action;
    }
    let assignmentOK=null;
    if(version===2){
      const equal=(a,b)=>a.length===b.length&&b.every((v,i)=>a[i]===v);
      const targets=equal(c.targets,d.targets),statuses=equal(c.statuses,d.statuses);
      checks.push({id:'targets',label:'Review order',pass:targets},
        {id:'statuses',label:'Group decisions',pass:statuses});
      assignmentOK=targets&&statuses;
      correction.targets=[...d.targets];
      correction.statuses=[...d.statuses];
    }
    const arithmeticOK=checks.slice(0,4).every(x=>x.pass);
    const decisionOK=checks.slice(4).every(x=>x.pass);
    return {valid:true,ok:arithmeticOK&&decisionOK,version,assignmentOK,source:'unverified',balanced,arithmeticOK,decisionOK,
      checks,computed:d,correction,production_action_authorized:false};
  }catch{
    return invalid('The packet could not be verified.');
  }
}
