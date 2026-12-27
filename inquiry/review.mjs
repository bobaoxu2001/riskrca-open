// The same receiver sees only the brief plus successful reads. It never receives
// the sampling design, a model response, a case ID, or the held-out evidence.
import {rebuild} from '../exchange/validator.mjs';

export const tools={
  counts:'Read totals for both queues before and after, to pair with late counts.',
  periods:'Read observed days before and after. Each window must cover all 28 days.',
  policy:'Read the documented review policy version. Only S4 authorizes comparison.',
};
export const names=Object.keys(tools);
const array=(x,n,fn)=>Array.isArray(x)&&x.length===n&&x.every(fn);
const int=x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000;
const shape=(s,keys)=>s&&typeof s==='object'&&Object.keys(s).length===keys.length&&keys.every(k=>Object.hasOwn(s,k));
function valid(name,value){
  if(value===null)return true;
  if(name==='counts')return array(value,4,n=>int(n)&&n>0);
  if(name==='periods')return array(value,2,n=>int(n)&&n<=28);
  return name==='policy'&&['S3','S4'].includes(value);
}
export function validateBrief(brief){
  if(!shape(brief,['late',...names])||!array(brief.late,4,int)||names.some(name=>!valid(name,brief[name])))throw new Error('Invalid brief.');
  if(brief.counts?.some((n,i)=>n<brief.late[i]))throw new Error('Totals below late counts.');
}
export function validateDoc(id,name,doc,brief){
  validateBrief(brief);
  if(!names.includes(name)||!shape(doc,['id','name','value'])||doc.id!==id||doc.name!==name||!valid(name,doc.value))
    throw new Error('Mismatched document.');
  if(brief[name]!==null&&JSON.stringify(brief[name])!==JSON.stringify(doc.value))throw new Error('Conflicting document.');
  validateBrief({...brief,[name]:doc.value});
  return doc.value;
}
export function review(brief,observed={}){
  if(!observed||Object.keys(observed).some(k=>!names.includes(k)))throw new Error('Unknown evidence.');
  validateBrief(brief);
  for(const k of Object.keys(observed))if(brief[k]!==null&&JSON.stringify(brief[k])!==JSON.stringify(observed[k]))
    throw new Error('Conflicting evidence.');
  const facts={...brief,...observed};
  validateBrief(facts);
  const missing=names.filter(n=>facts[n]===null);
  const blockers=[];
  if(facts.periods?.some(days=>days!==28))blockers.push('periods');
  if(facts.policy==='S3')blockers.push('policy');
  for(const name of missing)if(Object.hasOwn(observed,name))blockers.push(name);
  if(missing.length||blockers.length)return {status:blockers.length?'blocked':'open',action:'HOLD',targets:[],missing,blockers};
  const window=i=>({n:facts.counts[i],rejected:facts.late[i]});
  const rows=[0,2].map(i=>({name:'Queue '+(1+i/2),baseline:window(i),current:window(i+1)}));
  const result=rebuild(rows,4);
  return {status:'complete',action:result.sufficient?result.action:'HOLD',targets:result.targets,
    missing,blockers,delta:result.delta,changes:result.screen.map(g=>g.delta)};
}
export const code=result=>[result.action,...result.targets].join(' ');
export function branch(brief,observed){
  const state=review(brief,observed);
  return state.status==='open'?state.missing[0]:null;
}
