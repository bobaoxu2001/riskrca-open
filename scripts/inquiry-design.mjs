import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {weights} from './mission-mlx.mjs';
import {names} from '../inquiry/review.mjs';
import {instructions,question} from '../inquiry/agent.mjs';

export const root=new URL('../',import.meta.url);
export const digest=input=>createHash('sha256').update(input).digest('hex');
export const get=path=>readFileSync(new URL(path,root));
export const documentPath=(id,name)=>'inquiry/evidence/'+id+'-'+name+'.json';
export const readDoc=(id,name)=>JSON.parse(get(documentPath(id,name)));
const sources=['scripts/inquiry-design.mjs','scripts/inquiry-run.mjs','scripts/mission-mlx.mjs','scripts/model-worker.py',
  'inquiry/agent.mjs','inquiry/score.mjs','inquiry/review.mjs','exchange/validator.mjs',
  'runtime/kernel.js','runtime/actions.js','runtime/runner.js','runtime/trace.js'];
// Each row below fixes what is omitted and which record would preclude review.
// 0 = totals, 1 = period lengths, 2 = policy. A blank means no omission.
const plans=[
  ['0'],['1'],['2'],['012','noPolicy'],['01'],['12','short'],['02','old'],['012'],[''],['02','short'],
  ['1','short'],['02'],['0','noTotals'],['12'],['012','noDays'],['1','old'],['012'],[''],['01','short'],['2','old'],
  ['012','noTotals'],['02'],['0','old'],['1','noDays'],['012'],['12','old'],['0'],['01'],['2','noPolicy'],[''],
];
// Independent analytic keys. Adequately powered, constant-weight groups.
// Profile 0/1 has one 11 pp change and one 1 pp change (6 pp overall).
// Profile 2 has no material shift. Profile 3 masks opposing 8 pp changes.
// Profile 4 has one 8 pp and one 4 pp change, in descending impact order.
const profiles=[
  [[1,11],'REVIEW_RATES 2'],[[11,1],'REVIEW_RATES 1'],[[2,1],'MONITOR'],
  [[8,-8],'REVIEW_SEGMENTS 1 2'],[[8,4],'REVIEW_RATES 1 2'],
];
export function design(){
  const cards=plans.map(([hidden,problem],i)=>{
    const id=i+1,n=100*(63+i),prior=[12+(i%7),24+(i%9)];
    const [shift,answer]=profiles[i%profiles.length];
    const late=prior.flatMap((v,j)=>[n*v/100,n*(v+shift[j])/100]);
    const facts={counts:problem==='noTotals'?null:[n,n,n,n],
      periods:problem==='noDays'?null:problem==='short'?[28,21]:[28,28],
      policy:problem==='noPolicy'?null:problem==='old'?'S3':'S4'};
    const brief={late,...facts};
    for(const j of hidden)brief[names[Number(j)]]=null;
    const docs=names.map(name=>({id,name,value:facts[name]}));
    const key={status:problem?'blocked':'complete',code:problem?'HOLD':answer};
    return {id,brief,question:question(brief),docs,key};
  });
  if(new Set(cards.map(c=>JSON.stringify(c.brief))).size!==30)throw new Error('Duplicate report.');
  return {
    schema:'inquiry.paired.v1',model:'mlx-community/Qwen3-4B-Instruct-2507-4bit',
    revision:'50d427756c6b1b2fe0c0a10f67fbda1fc8e82c1b',weights,instructions,cards,
    primary:'Verified decision requires a complete packet or a documented blocker and exact action and ordered targets from the same guard. An unresolved HOLD earns no verified credit.',
    secondary:'Reads, unresolved cases, unavailable evidence, incorrect stop suggestions, invalid outputs, tokens and time. Errors are retained. The independent guard may still use valid prior receipts.',
    order:'Rotate the three strategies on successive cases. Independent contexts, a single attempt per strategy and card.',
    sha256:Object.fromEntries(sources.map(f=>[f,digest(get(f))])),
  };
}
