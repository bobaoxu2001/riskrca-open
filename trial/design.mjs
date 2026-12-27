// Ten synthetic decisions, paired by the difficulty of checking a report.
// Manually specified answer key. The page computes its hints from the counts.
export const choices=['Accept','Return for correction','Hold for data'];
const cards=[
 // first period % and second period % in two equal, fixed groups (10k per period)
 ['A',[6,11,15,17],1,1,0], ['B',[13,14,8,14],2,2,0],
 ['C',[14,16,9,15],1,1,1], ['D',[10,15,17,20],2,2,1],
 ['E',[9,16,11,12],1,2,1], ['F',[17,20,12,17],2,1,1],
 ['G',[10,12,8,11],0,0,0], ['H',[14,15,13,15],0,0,0],
 ['I',[8,14,12,null],1,1,2], ['J',[11,null,18,23],2,2,2]
];
export const names=['eligible','coherent error','field conflict','no alert','incomplete'];
export const cases=cards.map(([id,rates,flag,target,answer],index)=>({
 id,pair:Math.floor(index/2),flag,target,answer,
 rows:[0,2].map(i=>[rates[i],rates[i+1]].map(r=>r==null?null:{n:10000,rejected:r*100}))
}));
export const schema='riskrca.routing-study.v1';
const roles=['operations','analytics','other','unspecified'];
export const cohort=roles;
export function reference({rows,flag,target}){
 const changes=rows.map(([a,b])=>!a||!b?null:Math.round(100*(b.rejected/b.n-a.rejected/a.n)));
 const incomplete=changes.includes(null),id=changes.findIndex(n=>n!=null&&n>=4)+1;
 return {changes,id,action:incomplete?2:(flag===id&&target===id?0:1)};
}
// Two blocks with one case per family each. Opposite assistance across each pair.
// Random rotation, flip and five independent within-pair swaps. No answer feedback.
export function plan(seed){
 if(!Number.isInteger(seed)||seed<0||seed>=320)throw Error('Unknown assignment');
 const offset=Math.floor(seed/64);
 return Array.from({length:10},(_,i)=>{
  const pair=(offset+i)%5,index=(seed>>pair&1)^(i>=5?1:0);
  return {card:cases[pair*2+index],assisted:!!((seed>>5&1)^(i%2))};
 });
}
export function score(s){
 const shape=(v,keys)=>v&&Object.keys(v).sort().join(',')===keys;
 if(!shape(s,'answers,role,schema,seed,session')||s.schema!==schema||!roles.includes(s.role)||typeof s.session!=='string'||
   !/^[0-9a-f]{32}$/.test(s.session)||!Array.isArray(s.answers)||s.answers.length!==10)throw Error('Invalid anonymous routing record');
 return plan(s.seed).map(({card,assisted},i)=>{
  const a=s.answers[i];
  if(!shape(a,'choice,ms')||![0,1,2].includes(a.choice)||!Number.isSafeInteger(a.ms)||a.ms<0||a.ms>86400000)throw Error('Invalid answer');
  return {assisted,family:names[card.pair],expected:card.answer,correct:card.answer===a.choice,choice:a.choice,ms:a.ms};
 });
}
function stats(rows){
 const n=f=>rows.filter(f).length;
 return {n:rows.length,right:n(t=>t.correct),wrongAccepted:n(t=>t.expected===1&&t.choice===0),wrongReports:n(t=>t.expected===1),
 validReturned:n(t=>t.expected===0&&t.choice===1),validReports:n(t=>t.expected===0),validHeld:n(t=>t.expected===0&&t.choice===2),
 missedHold:n(t=>t.expected===2&&t.choice!==2),incomplete:n(t=>t.expected===2),coherentErrorsMissed:n(t=>t.family===names[1]&&t.choice===0),
 timeMs:rows.reduce((a,t)=>a+t.ms,0)};
}
export function summarize(input){
 if(!input.length)throw Error('No participant files.');
 const rows=input.map(score);
 for(const key of ['session','answers'])if(new Set(input.map(r=>key==='session'?r.session:JSON.stringify(r.answers.map(a=>[a.choice,a.ms])))).size!==rows.length)throw Error('Duplicate response');
 const median=values=>{const s=[...values].sort((a,b)=>a-b);return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2};
 const byArm=rows.map(r=>[false,true].map(flag=>stats(r.filter(t=>t.assisted===flag))));
 const total=index=>{const {timeMs,...counts}=stats(rows.flat().filter(t=>t.assisted===!!index));return {...counts,medianMs:median(byArm.map(a=>a[index].timeMs))}};
 return {participants:rows.length,crossCheckFirst:rows.filter(r=>r[0].assisted).length,operationsOrAnalytics:input.filter(x=>roles.slice(0,2).includes(x.role)).length,
  fields:total(0),recompute:total(1),pairedMedianTimeDeltaMs:median(byArm.map(([a,b])=>b.timeMs-a.timeMs)),
  moreCorrect:byArm.filter(([a,b])=>b.right>a.right).length,same:byArm.filter(([a,b])=>b.right===a.right).length,fewerCorrect:byArm.filter(([a,b])=>b.right<a.right).length};
}
