import {score} from './tasks.mjs';
const shape=(x,keys)=>x&&typeof x==='object'&&Object.keys(x).sort().join(',')===keys;
function median(a){
 const v=[...a].sort((a,b)=>a-b),n=v.length;
 return n?(v[Math.floor((n-1)/2)]+v[Math.floor(n/2)])/2:null;
}
// Supply only the cohort of consenting, independent reviewers. Do not infer
// a person's identity or status from an anonymous result file.
export function summarize(files) {
 const seen=new Set();
 const people=files.map(r=>{
   if(!shape(r,'answers,schema,seed')||!Array.isArray(r.answers)||r.answers.some(a=>!shape(a,'choice,ms')))throw Error('Use unedited anonymous exports.');
   const result=score(r),id=JSON.stringify([r.seed,...r.answers.map(a=>[a.choice,a.ms])]);
   if(seen.has(id))throw Error('Duplicate response. Check the files before pooling.');
   seen.add(id);
   return result;
 });
 const n=people.length;
 const arms=[false,true].map((assisted,i)=>{
    const rows=people.flatMap(p=>p.trials.filter(t=>t.assisted===assisted));
    const errors=rows.filter(r=>!r.correct);
    return {assisted,correct:rows.length-errors.length,total:rows.length,
      medianThreeCasesMs:median(people.map(p=>p.summary[i].elapsedMs)),
      errors:Object.fromEntries(['C','G','U'].map(k=>[k,errors.filter(r=>r.case.startsWith(k)).length]))};
 });
 const deltas=people.map(p=>p.summary[1].correct-p.summary[0].correct);
 return {participants:n,views:arms,assistedFirst:people.filter(p=>p.trials[0].assisted).length,
  paired:{moreCorrect:deltas.filter(d=>d>0).length,unchanged:deltas.filter(d=>d===0).length,
     lessCorrect:deltas.filter(d=>d<0).length,medianDifferenceMs:median(people.map(p=>p.summary[1].elapsedMs-p.summary[0].elapsedMs))}};
}
