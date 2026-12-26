// Six synthetic cohorts. Each matched pair has one plain and one assisted task.
// The fixed answer key was derived by hand, separately from investigate().
import {investigate} from '../evidence.mjs';
const pair=(name,a,b,c,d,u=0,v=0)=>({name,baseline:{n:a,rejected:b,unknown:u},current:{n:c,rejected:d,unknown:v}});
const options=[
 ['A change in the share of ads from each group','A change in rejection rates within groups','No change in the total','Not enough information'],
 ['Review group A first','Review group B first','No group rose by 5 percentage points','The groups can’t be compared'],
 ['The direction could flip','The rate definitely goes up','The rate definitely goes down','The rate always stays flat']
];
const prompts=[
 'Which factor makes the larger contribution to the overall change?',
 'With a five-point review threshold, which group’s rising rate warrants a closer look?',
 'If every unknown outcome could be either rejected or accepted, what can we conclude?'
];
export const tasks=[
 {key:'C1',type:0,correct:0,rows:[pair('A',3000,120,1000,50),pair('B',1000,240,3000,690)]},
 {key:'C2',type:0,correct:1,rows:[pair('A',2200,110,2000,300),pair('B',1800,270,2000,500)]},
 {key:'G1',type:1,correct:1,rows:[pair('A',2000,390,2000,190),pair('B',2000,100,2000,300)]},
 {key:'G2',type:1,correct:0,rows:[pair('A',1600,112,1600,240),pair('B',1600,400,1600,272)]},
 {key:'U1',type:2,correct:0,rows:[pair('A',800,80,800,90,80,12),pair('B',800,120,800,140,24,36)]},
 {key:'U2',type:2,correct:1,rows:[pair('A',900,90,900,130,13,21),pair('B',900,160,900,220,12,19)]},
].map(t=>({...t,prompt:prompts[t.type],options:options[t.type]}));
export function plan(seed){
  if(!Number.isInteger(seed)||seed<0||seed>15)throw new RangeError('Invalid assignment');
  const order=[0,1,2,0,1,2],arms=[0,1,0,1,0,1];
  return order.map((type,i)=>({task:tasks[type*2+(((seed>>type)&1)^(i>=3?1:0))],
    assisted:Boolean(arms[i]^((seed>>3)&1))}));
}
export function analyze(task){
  return investigate('custom',{rows:task.rows,coverage:task.type===2?'incomplete':'complete',threshold:task.type===1?5:2});
}
export function score(input){
  if(input?.schema!=='riskrca.pilot.v1'||!Array.isArray(input.answers)||input.answers.length!==6)throw new Error('Six answers required');
  const trials=plan(input.seed).map(({task,assisted},i)=>{
    const {choice,ms}=input.answers[i]||{};
    if(!Number.isInteger(choice)||choice<0||choice>3||!Number.isSafeInteger(ms)||ms<0||ms>86400000)throw new Error('Invalid trial');
    return {case:task.key,assisted,choice,correct:choice===task.correct,ms};
  });
  const summary=[false,true].map(assisted=>{
    const rows=trials.filter(r=>r.assisted===assisted);
    return {assisted,correct:rows.filter(r=>r.correct).length,elapsedMs:rows.reduce((n,r)=>n+r.ms,0)};
  });
  return {trials,summary};
}
