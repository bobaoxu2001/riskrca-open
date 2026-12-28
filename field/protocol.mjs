import {cards} from './cards.mjs';
export const schema='riskrca.field.9',limit=120000;
const halves=[[723,369,482],[284,615,951]];
export const origins={totals:'https://riskrca-publisher.vercel.app',rules:'https://riskrca-review.vercel.app'};
export const codePattern=/^[A-HJ-NP-Z2-9]{5}$/;
export function allocation(order){
  if(!['A','B','C','D'].includes(order))throw Error('Select a valid schedule.');
  const number='ABCD'.indexOf(order);
  return [0,1].map(i=>({arm:(number%2===i)?'manual':'assisted',ids:[...halves[(number<2?0:1)^i]]}));
}
export function randomOrder(){
  return 'ABCD'[crypto.getRandomValues(new Uint8Array(1))[0]%4];
}
export function schedule(order){
  return allocation(order).flatMap(({arm,ids})=>{
    for(let n=ids.length;n>1;n--){
      let b;
      do{b=crypto.getRandomValues(new Uint8Array(1))[0];}while(b>=256-256%n);
      const j=b%n;
      [ids[n-1],ids[j]]=[ids[j],ids[n-1]];
    }
    return ids.map(id=>({id,arm}));
  });
}
export function sourceURL(id,record){
  if(!Number.isInteger(id)||!Object.hasOwn(cards,id)||!Object.hasOwn(origins,record))throw Error('Unknown source.');
  return origins[record]+'/field/?case='+id;
}
export function revision(doc,id,record){
  const card=cards[id];
  if(!doc||!card||doc.series!=='shift-field-9'||doc.revision!==2||doc.record!==record||doc.id!==id||
     typeof doc.code!=='string'||!codePattern.test(doc.code))throw Error('Wrong shift or revision.');
  const valid=(x,low,high)=>Number.isSafeInteger(x)&&x>=low&&x<=high;
  if(record==='totals'&&valid(doc.q1,card.late[1],99999)&&valid(doc.q2,card.late[3],99999))
    return {q1:doc.q1,q2:doc.q2,code:doc.code};
  if(record==='rules'&&valid(doc.days,1,28)&&['S3','S4'].includes(doc.policy))
    return {days:doc.days,policy:doc.policy,code:doc.code};
  throw Error('The evidence is incomplete.');
}
// Two real, fixed-origin GETs. Never send the local session or a response.
export async function readBoth(id,{consent,signal}){
  if(consent!==true)throw Error('Approval required.');
  signal.throwIfAborted();
  const read=async field=>{
    const url=new URL(id+'.json',sourceURL(id,field)).href;
    const r=await fetch(url,{signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
    if(!r.ok||r.url!==url)throw Error('Missing record.');
    return revision(await r.json(),id,field);
  };
  const [totals,rules]=await Promise.all([read('totals'),read('rules')]);
  signal.throwIfAborted();
  return {totals,rules};
}
export function rateChange(card,q1,q2){
  return [q1,q2].map((n,i)=>{
    const j=2*i;
    if(!Number.isInteger(n)||n<card.late[j+1]||n>99999)return null;
    return 100*(card.late[j+1]/n-card.late[j]/card.counts[j]);
  });
}
