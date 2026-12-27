// Eight paired count variants per family. IDs are shuffled for sharing.
// No variant, seed, ID or source name is an input to the receiver's arithmetic.
import {rebuild} from '../exchange/validator.mjs';

export const familyCount=1024;
export const size=familyCount*8;
const order=[0,1,2];
const sources=['Harbor desk','Orchard desk','Cedar desk','Market desk','Hill desk','Lake desk'];
function random(seed){
  let state=seed>>>0;
  return limit=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return Math.floor(state/4294967296*limit);
  };
}
function shuffle(values,pick){
  const a=values.slice();
  for(let i=a.length-1;i>0;i--){
    const j=pick(i+1);
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}
const ids=shuffle(Array.from({length:size},(_,i)=>i+1),random(79467));
const index=new Map(ids.map((id,i)=>[id,i]));
export function familyIds(family){
  if(!Number.isInteger(family)||family<0||family>=familyCount)throw new Error('Unknown family.');
  return ids.slice(family*8,family*8+8);
}
const row=(n,a,b)=>({baseline:{n,rejected:a},current:{n,rejected:b}});
const shift=(n,p,d)=>row(n,Math.round(n*p/100),Math.round(n*(p+d)/100));
function packet(source,rows,targets,hold=false){
  rows.forEach((r,i)=>{r.name='Queue '+(i+1);});
  const statuses=rows.map((_,i)=>hold?'HOLD':targets.includes(i+1)?'REVIEW':'MONITOR');
  return {source,rows,proposal:{statuses,targets}};
}
export function reports(id){
  if(!index.has(id))throw new Error('Choose a valid round number.');
  const offset=index.get(id),family=Math.floor(offset/8),mask=offset%8;
  const pick=random(Math.imul(12401,family+1));
  const desks=shuffle(sources,pick),kinds=shuffle(order,pick);
  return kinds.map((kind,i)=>{
    const flipped=!!(mask&(1<<i)),source=desks[i];
    const n=10000*(1+pick(3)),larger=pick(2),first=pick(2),levels=[10+pick(8),19+pick(8)];
    const volume=j=>j===larger?1.5*n:n;
    if(kind===0){
      // Either queue can lead even with a smaller denominator.
      const moves=flipped?[4,9]:[6,7];
      return packet(source,levels.map((p,j)=>shift(volume(j),p,moves[Number(j!==larger)])),[first+1,2-first]);
    }
    if(kind===1){
      // Only one queue is proposed. Some pairs differ by one hundredth of a point.
      const narrow=family%2===0;
      const focus=flipped?1-first:first;
      const moves=j=>narrow?(j===first?(flipped?3.99:4):2):(j===focus?8:3);
      return packet(source,levels.map((p,j)=>shift(narrow?n*2:volume(j),p,moves(j))),[first+1]);
    }
    if(family%3===0){
      // The two windows have enough tickets, but one can have only nine events.
      const move=pick(4);
      const prior=flipped?[13+move,19+move]:[4,5];
      return packet(source,[row(120,prior[0],15+move),row(180,prior[1],22+move)],[],true);
    }
    if(family%3===1){
      // Exactly 4 pp can still have an adjusted interval overlapping zero.
      const low=15+pick(4);
      return packet(source,[shift(500,low,flipped?9:4),shift(500,low+2,4)],[]);
    }
    return packet(source,levels.map((p,j)=>shift(2*n,p,flipped&&j===first?4:3.99)),[]);
  });
}

export function check({rows,proposal}){
  const d=rebuild(rows,4);
  const matches=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
  const accepted=matches(d.statuses,proposal.statuses)&&matches(d.targets,proposal.targets);
  return {accepted,statuses:d.statuses,targets:d.targets,sufficient:d.sufficient,delta:d.delta,
    queues:d.screen.map((item,i)=>({delta:item.delta,ci:item.ci,contribution:d.segments[i].within,status:d.statuses[i]}))};
}
export function grade(items,selected){
  if(!Array.isArray(items)||items.length!==3||!Array.isArray(selected)||selected.length!==3||selected.some(x=>typeof x!=='boolean'))
    throw new Error('Three choices required.');
  const reviews=items.map((report,i)=>{
    const result=check(report);
    return {...result,correct:result.accepted===selected[i]};
  });
  return {reviews,correct:reviews.filter(r=>r.correct).length};
}
