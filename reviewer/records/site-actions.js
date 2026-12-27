import {rebuild} from '../claim.mjs';
export function independent({late,counts,periods,policy}){
  if(!counts||!periods||policy!=='S4'||periods.some(d=>d!==28))return {status:'hold'};
  const window=i=>({n:counts[i],rejected:late[i]});
  const result=rebuild([0,2].map(i=>({name:'Queue '+(i/2+1),baseline:window(i),current:window(i+1)})),4);
  if(!result.sufficient)return {status:'hold'};
  return {status:'complete',targets:result.targets,delta:result.delta,changes:result.screen.map(g=>g.delta),action:result.action};
}
const fields=['policy','review'];
export function registerActions(actions){
 actions.register({name:'read_revision',effect:'read',availability:'bridge',callerOrigins:['*'],
  description:'Read a versioned public handover record. Synthetic data only. Never dispatches tickets.',
  inputSchema:{type:'object',additionalProperties:false,required:['id','field'],properties:{
    id:{type:'integer',minimum:1,maximum:31,description:'Public shift number.'},
    field:{type:'string',enum:fields,description:'Which record to read.'}}},
  async execute({id,field}){
   if(!Number.isInteger(id)||id<1||id>31||!fields.includes(field))throw Error('Unknown record.');
   const url=new URL('./files/'+id+'-'+field+'.json',import.meta.url);
   const r=await fetch(url,{credentials:'omit',redirect:'error',cache:'no-store'});
   if(!r.ok)throw Error('Missing record.');
   const doc=await r.json();
   if(doc.id!==id||doc.field!==field||doc.series!=='support-shift-8')throw Error('Mismatched record.');
   if(field==='review')doc.value=independent(doc.value);
   return {...doc,ok:true,production_action_authorized:false};
  }
 });
}
