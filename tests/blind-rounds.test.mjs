import test from 'node:test';
import assert from 'node:assert/strict';
import {check,grade,reports,familyIds,familyCount,size} from '../blind/challenge.mjs';

const signature=items=>JSON.stringify(items.map(({source,proposal,rows})=>[source,proposal,rows.map(r=>[r.name,r.baseline.n,r.current.n])]));
const bits=flags=>flags.map(Number).join('');
const fixed={
  'Always A':(_,j)=>j===0,
  'Accept none':()=>false,
  'Accept every report':()=>true,
  'Back a smaller first queue':p=>{
    const i=p.proposal.targets[0];
    return !!i&&p.rows[i-1].current.n<p.rows[2-i].current.n;
  },
  'Back the queue named last in the dual proposal':(p,j,items)=>{
    const last=items.find(r=>r.proposal.targets.length===2).proposal.targets[1];
    return p.proposal.targets[0]===last;
  },
};
test('every family holds all labels and denominators fixed and spans all eight accepted subsets',()=>{
  const scores=Object.fromEntries(Object.keys(fixed).map(k=>[k,{allThree:0,perReport:0}]));
  const ids=new Set(),hist=Array(8).fill(0);
  const flags={big:false,small:false,hold:false,order:false,below:false,exact:false,interval:false};
  for(let group=0;group<familyCount;group++){
    const rounds=familyIds(group);
    const control=signature(reports(rounds[0])),patterns=new Set();
    for(const id of rounds){
      assert.ok(id>=1&&id<=size&&!ids.has(id));ids.add(id);
      const batch=reports(id);
      assert.equal(new Set(batch.map(p=>p.source)).size,3);
      assert.equal(signature(batch),control);
      const checked=batch.map(check),correct=checked.map(r=>r.accepted);
      patterns.add(bits(correct));hist[parseInt(bits(correct),2)]++;
      for(const [i,p] of batch.entries()){
        const r=checked[i],a=p.proposal.targets[0];
        if(r.accepted&&a){
          flags.big||=p.rows[a-1].current.n>p.rows[2-a].current.n;
          flags.small||=p.rows[a-1].current.n<p.rows[2-a].current.n;
        }
        flags.hold||=r.accepted&&!r.sufficient;
        flags.order||=r.targets.length===2&&r.targets[0]===p.proposal.targets[1];
        flags.interval||=r.accepted&&r.targets.length===0&&r.queues.every(q=>q.delta===4);
        flags.exact||=r.queues.some(q=>q.delta===4&&q.status==='REVIEW');
        flags.below||=r.queues.some(q=>q.delta===3.99&&q.status==='MONITOR');
      }
      for(const [name,select] of Object.entries(fixed)){
        const prediction=batch.map(select);
        const count=correct.filter((v,i)=>prediction[i]===v).length;
        scores[name].allThree+=Number(count===3);
        scores[name].perReport+=count;
      }
    }
    assert.equal(patterns.size,8);
  }
  assert.equal(ids.size,size);
  assert.deepEqual(hist,Array(8).fill(familyCount));
  assert.ok(Object.values(flags).every(Boolean));
  for(const s of Object.values(scores)){
    assert.equal(s.allThree,size/8);assert.equal(s.perReport,size*3/2);
  }
  console.table(scores);
});
test('acceptance is recomputed for edited counts and never read from the round ID',()=>{
  const p=reports(1).find(p=>p.proposal.targets.length===2);
  const initial=check(p);
  assert.ok(initial.accepted);
  p.rows.forEach(r=>{r.current.rejected=r.baseline.rejected;});
  assert.equal(check(p).accepted,false);assert.deepEqual(check(p).targets,[]);
  const batch=reports(1);
  assert.equal(grade(batch,[true,true,true]).correct,3);
  assert.equal(grade(batch,[false,false,false]).correct,0);
  assert.throws(()=>grade(batch,[1,0,1]));
  for(const id of [0,1.2,'17',size+1])assert.throws(()=>reports(id));
});
